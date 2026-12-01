"""Fill missing locations from public (logged-out) LinkedIn profile pages.

Resumable: every fetch is cached in data/scrape_cache.jsonl, and found locations are appended to
data/location_overrides.csv, which merge_people.py applies. Stops on its own when LinkedIn starts blocking.

  python3 scripts/scrape_locations.py                 # Supernova people first, then connections by fit
  python3 scripts/scrape_locations.py --group supernova --limit 50
"""
import argparse
import csv
import html
import json
import random
import re
import subprocess
import sys
import time
import unicodedata
from datetime import date, datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
CACHE = DATA / 'scrape_cache.jsonl'
OVERRIDES = DATA / 'location_overrides.csv'
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'

LD_JSON = re.compile(r'<script type="application/ld\+json">(.*?)</script>', re.S)
OG_DESC = re.compile(r'<meta property="og:description" content="([^"]*)"')


def fold(s):
    s = unicodedata.normalize('NFKD', s or '')
    return ''.join(c for c in s if not unicodedata.combining(c)).casefold().strip()


def parse(page):
    """Return (name_on_page, location) from a public profile page."""
    name = location = ''
    for block in LD_JSON.findall(page):
        try:
            data = json.loads(block)
        except ValueError:
            continue
        for node in data.get('@graph', [data]):
            if node.get('@type') == 'Person':
                name = name or node.get('name', '')
                addr = node.get('address') or {}
                if isinstance(addr, dict):
                    location = location or addr.get('addressLocality', '')
    if not location:
        m = OG_DESC.search(page)
        if m:
            desc = html.unescape(m.group(1))
            loc = re.match(r'Location:\s*([^·]+)', desc)
            if loc:
                location = loc.group(1).strip()
    return html.unescape(name).strip(), html.unescape(location).strip()


def fetch(url):
    """Return (status, final_url, page). status: ok | blocked | missing | error:<code>.

    Uses curl: LinkedIn stalls Python's own HTTP client but serves curl normally.
    """
    marker = '\n__CURL_META__ '
    cmd = ['curl', '-s', '-L', '--compressed', '--max-time', '40', '-A', UA,
           '-H', 'Accept-Language: en-US,en;q=0.9',
           '-w', marker + '%{http_code} %{url_effective}', url]
    try:
        out = subprocess.run(cmd, capture_output=True, timeout=60).stdout.decode('utf-8', 'ignore')
    except subprocess.TimeoutExpired:
        return 'error:timeout', url, ''
    page, _, meta = out.rpartition(marker)
    code, _, final = meta.strip().partition(' ')
    if code in ('999', '429'):
        return 'blocked', final or url, ''
    if code in ('404', '410'):
        return 'missing', final or url, ''
    if code != '200':
        return f'error:{code or "network"}', final or url, ''
    if 'authwall' in final or '/login' in final or '/checkpoint' in final:
        return 'blocked', final, ''
    if '"@type":"Person"' not in page.replace(' ', '') and 'og:description' not in page:
        return 'blocked', final, ''
    return 'ok', final, page


def load_cache():
    done = {}
    if CACHE.exists():
        for line in CACHE.read_text().splitlines():
            if line.strip():
                row = json.loads(line)
                done[row['id']] = row
    return done


def worklist(group):
    people = json.loads((ROOT / 'src' / 'people.json').read_text())
    todo = [p for p in people if p.get('linkedin_url') and not p.get('location')]
    supernova = [p for p in todo if 'Supernova database' in p['tags']]
    connections = [p for p in todo if 'Supernova database' not in p['tags']]
    connections.sort(key=lambda p: (p.get('fit', 9), p.get('name', '')))
    return {'supernova': supernova, 'connections': connections, 'all': supernova + connections}[group]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--group', choices=['all', 'supernova', 'connections'], default='all')
    ap.add_argument('--limit', type=int, default=0, help='stop after this many fetches (0 = no limit)')
    ap.add_argument('--min-delay', type=float, default=5)
    ap.add_argument('--max-delay', type=float, default=9)
    ap.add_argument('--retry-blocked', action='store_true', help='refetch people whose last attempt was blocked')
    args = ap.parse_args()

    DATA.mkdir(exist_ok=True)
    if not OVERRIDES.exists():
        OVERRIDES.write_text('id,location,source,note\n')
    cache = load_cache()
    retry = {'blocked'} if args.retry_blocked else set()
    todo = [p for p in worklist(args.group)
            if p['id'] not in cache or cache[p['id']]['status'].startswith('error') or cache[p['id']]['status'] in retry]
    print(f'{len(todo)} profiles to fetch ({args.group}); {len(cache)} already in cache', flush=True)

    fetched = found = blocked_in_row = 0
    today = date.today().isoformat()
    with CACHE.open('a') as cache_out, OVERRIDES.open('a', newline='') as ov:
        writer = csv.writer(ov)
        for person in todo:
            if args.limit and fetched >= args.limit:
                break
            status, final, page = fetch(person['linkedin_url'])
            fetched += 1
            name_on_page, location, note = '', '', ''
            if status == 'ok':
                name_on_page, location = parse(page)
                first = fold((person.get('name') or '').split(' ')[0])
                if name_on_page and first and not fold(name_on_page).startswith(first):
                    status, note = 'name_mismatch', f'page shows {name_on_page}'
                    location = ''
                elif not location:
                    status = 'no_location'
            row = dict(id=person['id'], url=person['linkedin_url'], final_url=final, status=status,
                       name_on_page=name_on_page, location=location, note=note,
                       fetched_at=datetime.now(timezone.utc).isoformat(timespec='seconds'))
            cache_out.write(json.dumps(row, ensure_ascii=False) + '\n')
            cache_out.flush()
            if location:
                writer.writerow([person['id'], location, f'LinkedIn public profile ({today})', ''])
                ov.flush()
                found += 1
            print(f'[{fetched}/{len(todo)}] {status:13} {person.get("name", "")[:30]:30} {location}', flush=True)

            blocked_in_row = blocked_in_row + 1 if status == 'blocked' else 0
            if blocked_in_row >= 3:
                print('LinkedIn is blocking requests. Stopping; run again later to resume.', flush=True)
                break
            time.sleep(random.uniform(args.min_delay, args.max_delay))

    print(f'Done: {fetched} fetched, {found} locations found.', flush=True)
    subprocess.run([sys.executable, str(ROOT / 'scripts' / 'merge_people.py')], cwd=ROOT / 'scripts', check=True)


if __name__ == '__main__':
    main()

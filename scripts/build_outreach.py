"""Build outreach from connections minus confirmed and possible database matches."""
import argparse
import csv
import json
import re
import unicodedata
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]


def profile_key(value):
    match = re.search(r'(?:linkedin\.com/)?in/([^/?#]+)', unquote(value).casefold())
    return match[1].rstrip('/') if match else ''


def name_key(value):
    return ' '.join(re.sub(r'[^\w\s]', '', unicodedata.normalize('NFKC', value).casefold()).split())


def partition(connections, database):
    urls = {profile_key(row['linkedin_url']) for row in database} - {''}
    names = {}
    for row in database:
        key = name_key(row['name'])
        if key:
            names.setdefault(key, []).append(row)
    eligible, confirmed, review = [], [], []
    for row in connections:
        if profile_key(row['url']) in urls:
            confirmed.append(row)
        elif name_key(row['name']) in names:
            review.append((row, names[name_key(row['name'])]))
        else:
            eligible.append(row)
    return eligible, confirmed, review


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--review-csv', type=Path)
    args = parser.parse_args()
    src = ROOT / 'src'
    connections = json.loads((src / 'connections.json').read_text())
    database = json.loads((src / 'database.json').read_text())
    scored = json.loads((src / 'leads.json').read_text())
    eligible, confirmed, review = partition(connections, database)
    scores = {profile_key(row[5]): row for row in scored['leads'] if profile_key(row[5])}
    leads = []
    for row in eligible:
        score = scores[profile_key(row['url'])]
        # Membership is computed above; the old scored membership flag is ignored.
        leads.append([row['name'], row['position'], row['company'], score[3], score[4], row['url'], 0, int(row['year'] or 0)])
    keys = [profile_key(row[5]) for row in leads]
    assert len(keys) == len(set(keys)), 'Duplicate outreach profiles'
    assert len(eligible) + len(confirmed) + len(review) == len(connections)
    result = dict(leads=leads, reasons=scored['reasons'], counts=dict(connections=len(connections), database=len(database), confirmed=len(confirmed), review=len(review), outreach=len(leads)))
    (src / 'outreach.json').write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')) + '\n')
    if args.review_csv:
        args.review_csv.parent.mkdir(parents=True, exist_ok=True)
        with args.review_csv.open('w', newline='') as out:
            writer = csv.writer(out)
            writer.writerow(['Connection name', 'Connection LinkedIn', 'Company', 'Position', 'Supernova name', 'Supernova LinkedIn', 'Supernova role', 'Review reason'])
            for row, candidates in review:
                for candidate in candidates:
                    writer.writerow([row['name'], row['url'], row['company'], row['position'], candidate['name'], candidate['linkedin_url'], candidate['job_title'] or candidate['headline'], 'Same normalized name; different profile URLs. Identity unconfirmed.'])
    print(json.dumps(result['counts']))


if __name__ == '__main__':
    main()

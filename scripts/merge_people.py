"""Merge every data source into one tagged people list (src/people.json + data/people.csv).

One row per person. People are matched by LinkedIn profile URL. Tags say where each person appears.
"""
import csv
import json
import re
import shutil
from pathlib import Path

from build_outreach import name_key, profile_key

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'src'

TAG_CONNECTION = "Barry's connection"
TAG_DATABASE = 'Supernova database'
TAG_BOTH = 'In both'
TAG_OUTREACH = 'Founder network (outreach)'
TAG_CAMPAIGN = 'People to connect with'
TAG_NAME_MATCH = 'Possible name match (review)'
TAG_FUND = 'Fund or VC'
FIT_LABEL = ['Best fit', 'Good fit', 'Maybe', 'Lower']

FIELDS = [
    'id', 'name', 'linkedin_url', 'tags',
    # From Barry's connections
    'company', 'position', 'connected_on', 'connected_iso', 'connected_year',
    # From the Supernova database
    'supernova_keys', 'job_title', 'headline', 'location', 'location_raw',
    'primary_sector', 'secondary_sector', 'expertise_tags', 'areas_of_expertise',
    # Scoring (connections only)
    'fit', 'fit_label', 'fit_reason',
    # Campaign (Supernova people not in connections)
    'campaign_step', 'possible_connections',
    # Where a filled-in location came from (blank = original data)
    'location_source',
    # Web research for Best fit leads (data/best_fit_locations_progress.csv)
    'location_level', 'location_confidence', 'location_sources', 'location_notes',
    # Local profile photo, relative to the site root (public/lead-photos/)
    'photo',
    # Business research for Best fit leads (data/best_fit_research.csv)
    'research_status', 'companies_owned', 'companies_owned_names', 'personal_website', 'company_website',
    'net_worth', 'portfolio', 'amount_invested', 'funding_received', 'research_sources',
    'research_confidence', 'research_notes',
    # Round 2 research: exits, current project, money in/out now (data/best_fit_research_round2.csv)
    'exit_company', 'exit_date', 'exit_price', 'current_project', 'current_funding_received',
    'current_funding_invested', 'round2_sources', 'round2_confidence', 'round2_notes',
    # Enriched lead data (data/best_fit_leads_enriched.csv)
    'current_title', 'company_verified', 'secondary_affiliation', 'lead_category', 'linkedin_status',
    'linkedin_followers', 'education', 'investment_stages', 'investment_sectors', 'typical_check_size',
    'notable_investments', 'bio', 'public_email', 'company_email', 'twitter_url', 'crunchbase_url',
    'nfx_url', 'vcsheet_url', 'enrichment_sources', 'enrichment_notes',
    # Derived: holds a founder/managing role now ("yes"/""), and evidence of a founder exit
    'founder_role_now', 'founder_exit',
]

# Values in the enriched file that are wrong for this person (checked by hand).
ENRICH_DROP = {
    'Adam Adler': {'company_contact_email'},          # belongs to Indian Type Foundry
    'Celia Hart': {'company_contact_email'},          # misspelled domain (supenovainvest.com)
    'David Barad': {'public_direct_email', 'bio_and_background', 'investment_stages', 'investment_sectors'},
    'Dipak Patel': {'bio_and_background', 'nfx_signal_url'},  # describe a different Dipak/Dipam Patel
    'Elizabeth Xu, Ph.D.': {'bio_and_background'},    # placeholder page ("Phone 11111111 ... test")
    'Katya Kohen': {'public_direct_email'},           # old Techstars address; she is at Stifel
    'Selene C.': {'bio_and_background'},              # Instagram snippet
    'Luke Cherrington': {'bio_and_background'},       # news snippet about other people
}
# Country column is wrong for these; the location text is right.
COUNTRY_FIX = {'São Paulo': 'Brazil', 'Gothenburg': 'Sweden', 'Amsterdam': 'Netherlands'}
BOILERPLATE = [
    r"View [^.]*?profile on LinkedIn, a professional community of 1 billion(?: members)?(?:\.|\.\.\.|…)",
    r"View the executive profile of .*?business contacts\.",
    r"View [^.]*?profile for company associations.*?profiles\.",
    r"(?:[^·]*· )?(?:Experience|Education|Location): [^·]*(?:·[^·]*?)*?\d+\+? connections on LinkedIn\.",
    r"View [^.]*?business profile as .*",
    r"\b[A-Z][a-z]{2} \d{1,2}, \d{4} · ",
    r"Signal uses Gmail.*",
    r"View [^.]*?profile on LinkedIn, a(?:\.\.\.|…)",
    r"There are \d+ professionals named.*",
    r"Find contact's direct.*",
]
# Snippets from business registries or people-search sites (can include home addresses): drop the whole bio.
JUNK_BIO = re.compile(r'registered agent|sole principal|annual re|Discover Company Info|\d{5}-\d{4}', re.I)


def clean_bio(text):
    text = (text or '').split(' | ')[0].strip()  # later parts repeat the research notes
    for pattern in BOILERPLATE:
        text = re.sub(pattern, ' ', text)
    if JUNK_BIO.search(text):
        return ''
    text = re.sub(r'\s+', ' ', text).strip(' ·')
    if text.endswith('...'):
        text = text[:-3].rstrip() + '…'
    if len(text) < 40:
        return ''
    return text if text[-1] in '.…!?)"' else text + '…'  # snippet was cut mid-sentence


ACTIVE_ROLE = re.compile(r"\bco-?\s?founder|\bfounder\b|founding (general )?partner|managing (general )?partner|"
                         r"managing director|managing member|general partner|\bgp\b|\bceo\b|chief executive|"
                         r"\bpresident\b|\bchair(man|woman|person)?\b|\bowner\b", re.I)
FORMER = re.compile(r"\b(former|ex-|past|retired)\b", re.I)
SALE = re.compile(r"\b(sold|acquired|acquisition|ipo|merged|bought by|exited)\b", re.I)
NO_SALE = re.compile(r"\b(no|not|without)\b[^;.]{0,30}\b(exit|acquisition|sale|sold|acquired)|not yet searched|outcome not found|out of business", re.I)
FOUNDED = re.compile(r"\bco-?\s?found|\bfound(er|ed|ing)\b", re.I)
# Checked by hand: founder exits stated only in prose, and exits that were not as a founder.
FOUNDER_EXIT_MANUAL = {
    'Mitchel Laskey': 'Built and exited companies as a founder/CEO (per bio)',
    'Robert Lang': 'Multi-time founder who built and exited companies (per bio)',
    'Sean Wolfington': 'Founded, grew and sold 18 tech companies (per bio)',
    'Brian Frank': 'Built seven startups with three exits, one sold to Google (per bio)',
    'Mala Ramakrishnan': 'Three earlier startups incl. CuVo (acquired)',
}
NOT_FOUNDER_EXIT = {'Brent Hill', 'Lee Essner', 'Oskar Serrander', 'Paul Klein', 'Paresh Mehta', 'Jon Suarez-Davis (jsd)',
                    'Todd Marcelle', 'Hadley Harris'}


PAST_ITEM = re.compile(r"\b(left|former|ex-|until|stepped down|sold|acquired|exited|retired|shut|closed)\b|\d{4}\s*[–-]\s*\d{4}", re.I)


def holds_founder_role(person):
    """'yes' if a current title, or a company they still run, shows a founder or managing role."""
    for title in (person['current_title'], person['position'], person['job_title'], person['headline']):
        if title and ACTIVE_ROLE.search(title) and not FORMER.search(title):
            return 'yes'
    for item in person['companies_owned_names'].split(';'):
        if ACTIVE_ROLE.search(item) and not PAST_ITEM.search(item):
            return 'yes'
    return ''


def founder_exit(person):
    """Short evidence that the person founded a company that was sold, merged or went public."""
    name = person['name']
    if name in FOUNDER_EXIT_MANUAL:
        return FOUNDER_EXIT_MANUAL[name]
    if name in NOT_FOUNDER_EXIT:
        return ''
    owned = [item.strip() for item in person['companies_owned_names'].split(';') if item.strip()]
    exit_co = person['exit_company']
    if exit_co and SALE.search(exit_co) and not NO_SALE.search(exit_co):
        lead = exit_co.split(' (')[0].strip().casefold()
        if FOUNDED.search(exit_co) or any(lead and lead in o.casefold() and FOUNDED.search(o) for o in owned):
            return exit_co
    for item in owned:
        if FOUNDED.search(item) and SALE.search(item) and not NO_SALE.search(item):
            return item
    return ''


def specific(location):
    """True if a location names more than a country."""
    return ',' in location or any(w in location for w in ('Area', 'Greater', 'Metro', 'Region'))


def load(name):
    return json.loads((SRC / name).read_text())


def blank():
    return {f: '' for f in FIELDS} | {'tags': [], 'supernova_keys': [], 'possible_connections': []}


def add_tag(person, tag):
    if tag not in person['tags']:
        person['tags'].append(tag)


def fill(person, values):
    """Set fields that are still empty; never overwrite an earlier value."""
    for field, value in values.items():
        if value not in ('', None) and person[field] in ('', None):
            person[field] = value


def main():
    connections = load('connections.json')
    database = load('database.json')
    scored = load('leads.json')
    outreach = load('outreach.json')
    campaign = load('campaign.json')

    people = {}

    # 1. Barry's connections (all have a profile URL).
    for row in connections:
        key = profile_key(row['url'])
        person = people.setdefault(key, blank())
        add_tag(person, TAG_CONNECTION)
        fill(person, dict(id=key, name=row['name'], linkedin_url=row['url'], company=row['company'],
                          position=row['position'], connected_on=row['connected'],
                          connected_iso=row['iso'], connected_year=row['year']))

    # 2. Supernova database. Rows without a URL get their own entry keyed by database key.
    for row in database:
        key = profile_key(row['linkedin_url']) or 'supernova:' + row['key']
        person = people.setdefault(key, blank())
        add_tag(person, TAG_DATABASE)
        person['supernova_keys'].append(row['key'])
        fill(person, dict(id=key, name=row['name'], linkedin_url=row['linkedin_url'], job_title=row['job_title'],
                          headline=row['headline'], location=row['location'], location_raw=row['location_raw'],
                          primary_sector=row['primary_economic_sector'],
                          secondary_sector=row['secondary_economic_sector'],
                          expertise_tags=row['expertise_tags'], areas_of_expertise=row['areas_of_expertise']))

    # 3. Fit scores for connections.
    reasons = scored['reasons']
    for lead in scored['leads']:
        person = people.get(profile_key(lead[5]))
        if person and TAG_CONNECTION in person['tags']:
            reason = reasons[lead[4]]
            fill(person, dict(fit=lead[3], fit_label=FIT_LABEL[lead[3]], fit_reason=reason))
            if 'fund or VC' in reason:
                add_tag(person, TAG_FUND)

    # 4. Tab membership tags.
    outreach_keys = {profile_key(lead[5]) for lead in outreach['leads']}
    db_names = {name_key(r['name']) for r in database} - {''}
    for key, person in people.items():
        in_conn = TAG_CONNECTION in person['tags']
        in_db = TAG_DATABASE in person['tags']
        if in_conn and in_db:
            add_tag(person, TAG_BOTH)
        if key in outreach_keys:
            add_tag(person, TAG_OUTREACH)
        elif in_conn and not in_db and name_key(person['name']) in db_names:
            add_tag(person, TAG_NAME_MATCH)

    # 5. Campaign rows: match by URL, else by Supernova name among URL-less records.
    url_less = {name_key(p['name']): k for k, p in people.items() if k.startswith('supernova:')}
    unmatched = 0
    for row in campaign:
        key = profile_key(row['url']) or url_less.get(name_key(row['name']))
        person = people.get(key)
        if not person:
            unmatched += 1
            continue
        add_tag(person, TAG_CAMPAIGN)
        fill(person, dict(campaign_step=row['step']))
        person['possible_connections'] = row['possible']
        if row['possible']:
            add_tag(person, TAG_NAME_MATCH)

    # 6. Web research on Best fit leads, matched by name + company (name alone only if unique).
    research = ROOT / 'data' / 'best_fit_locations_progress.csv'
    researched = 0
    if research.exists():
        def company_key(value):
            return ''.join(ch for ch in (value or '').casefold() if ch.isalnum())
        by_name = {}
        for person in people.values():
            by_name.setdefault(name_key(person['name']), []).append(person)
        with research.open(newline='', encoding='utf-8-sig') as f:
            for row in csv.DictReader(f):
                candidates = by_name.get(name_key(row['name']), [])
                exact = [p for p in candidates if company_key(p['company']) == company_key(row['company'])]
                matches = exact or (candidates if len(candidates) == 1 else [])
                if len(matches) != 1:
                    print('Research row not matched:', row['name'], '|', row['company'])
                    continue
                person = matches[0]
                person['location_confidence'] = row['confidence'].strip()
                person['location_level'] = row['location_level'].strip()
                person['location_sources'] = row['sources'].strip()
                person['location_notes'] = row['notes'].strip()
                location = row['location'].strip()
                if location and not person['location']:
                    person['location'] = location
                    person['location_source'] = f"Web research ({row['confidence'].strip()} confidence)"
                researched += 1

    # 7. Profile photos (linkedin_profile_photos/linkedin_photos_mapping.csv + photos/), copied to public/lead-photos/.
    photo_dir = ROOT / 'linkedin_profile_photos'
    photo_map = photo_dir / 'linkedin_photos_mapping.csv'
    photos_added = 0
    if photo_map.exists():
        out_dir = ROOT / 'public' / 'lead-photos'
        out_dir.mkdir(parents=True, exist_ok=True)
        with photo_map.open(newline='', encoding='utf-8-sig') as f:
            for row in csv.DictReader(f):
                if row['status'] != 'downloaded' or not row['photo_filename']:
                    continue
                src = photo_dir / 'photos' / row['photo_filename']
                person = people.get(profile_key(row['linkedin']))
                if not src.exists() or not person:
                    print('Photo not matched:', row['name'], row['linkedin'], row['photo_filename'])
                    continue
                safe = re.sub(r'[^a-z0-9-]', '_', person['id'].casefold())
                dest = out_dir / f"{safe}{src.suffix.lower()}"
                shutil.copyfile(src, dest)
                person['photo'] = f'lead-photos/{dest.name}'
                photos_added += 1

    # 8. Business research (companies owned, websites, net worth, portfolio, money in/out), matched by id.
    business = ROOT / 'data' / 'best_fit_research.csv'
    business_rows = 0
    if business.exists():
        with business.open(newline='', encoding='utf-8') as f:
            for row in csv.DictReader(f):
                person = people.get(row['id'])
                if not person or row['status'] == 'todo':
                    continue
                person['research_status'] = row['status']
                for field in ('companies_owned', 'companies_owned_names', 'personal_website', 'company_website',
                              'net_worth', 'portfolio', 'amount_invested', 'funding_received'):
                    person[field] = row[field].strip()
                person['research_sources'] = row['sources'].strip()
                person['research_confidence'] = row['confidence'].strip()
                person['research_notes'] = row['notes'].strip()
                business_rows += 1

    # 9. Round 2 research (net worth refresh, exits, current startup & money).
    round2 = ROOT / 'data' / 'best_fit_research_round2.csv'
    round2_rows = 0
    if round2.exists():
        with round2.open(newline='', encoding='utf-8') as f:
            for row in csv.DictReader(f):
                person = people.get(row['id'])
                if not person or row['status'] == 'todo':
                    continue
                for field in ('exit_company', 'exit_date', 'exit_price', 'current_project',
                              'current_funding_received', 'current_funding_invested'):
                    person[field] = row[field].strip()
                if row['net_worth'].strip():
                    person['net_worth'] = row['net_worth'].strip()
                person['round2_sources'] = row['sources'].strip()
                person['round2_confidence'] = row['confidence'].strip()
                person['round2_notes'] = row['notes'].strip()
                round2_rows += 1

    # 10. Location overrides found by hand or web lookup (data/location_overrides.csv: id,location,source,note).
    overrides = ROOT / 'data' / 'location_overrides.csv'
    applied = 0
    if overrides.exists():
        with overrides.open(newline='', encoding='utf-8') as f:
            for row in csv.DictReader(f):
                person = people.get(row['id'].strip())
                location = row['location'].strip()
                if person and location and not person['location']:
                    person['location'] = location
                    person['location_source'] = row.get('source', '').strip()
                    applied += 1

    # 11. Enriched lead data: titles, contact links, investing profile, bio, and better locations.
    enriched = ROOT / 'data' / 'best_fit_leads_enriched.csv'
    enriched_rows = relocated = 0
    if enriched.exists():
        with enriched.open(newline='', encoding='utf-8-sig') as f:
            for row in csv.DictReader(f):
                person = people.get(profile_key(row['linkedin_url']))
                if not person:
                    print('Enriched row not matched:', row['name'], row['linkedin_url'])
                    continue
                row = {k: ('' if k in ENRICH_DROP.get(row['name'], ()) else (v or '').strip()) for k, v in row.items()}
                enriched_rows += 1
                person.update(
                    current_title=row['current_title'], company_verified=row['company_verified'],
                    secondary_affiliation=row['secondary_affiliation'], lead_category=row['lead_category'],
                    linkedin_status=row['linkedin_status'], linkedin_followers=row['linkedin_followers'],
                    education=row['education'], investment_stages=row['investment_stages'],
                    investment_sectors=row['investment_sectors'], typical_check_size=row['typical_check_size'],
                    notable_investments=row['notable_investments'], bio=clean_bio(row['bio_and_background']),
                    public_email=row['public_direct_email'], company_email=row['company_contact_email'],
                    twitter_url=row['twitter_x_url'], crunchbase_url=row['crunchbase_url'],
                    nfx_url=row['nfx_signal_url'], vcsheet_url=row['vcsheet_url'],
                    enrichment_sources=row['enrichment_sources'], enrichment_notes=row['research_notes'])
                fill(person, dict(company_website=row['company_website'], personal_website=row['personal_or_blog_url']))

                # Location: add the country when missing, then use it if ours is blank or weaker.
                location, country = row['location'], row['country']
                for city, real in COUNTRY_FIX.items():
                    if city in location:
                        country = real
                if location and country and country.casefold() not in location.casefold() \
                        and not location.endswith((', US', ', UK', 'Puerto Rico')):
                    location = f'{location}, {country}'
                old, old_conf = person['location'], person['location_confidence']
                new_conf = row['location_confidence']
                better = not old or (new_conf == 'High' and not old_conf.startswith('High') and specific(location))
                if location and better:
                    if old and old != location:
                        note = f'Earlier research said {old} ({old_conf or "no"} confidence).'
                        person['location_notes'] = f"{person['location_notes']} {note}".strip()
                    person['location'] = location
                    person['location_confidence'] = new_conf
                    person['location_level'] = row['location_level'] or person['location_level']
                    person['location_source'] = 'Enriched lead data'
                    relocated += 1

    # 12. Derived founder status (Best fit filter: current founder/managing role vs exited founder).
    for person in people.values():
        if person['fit'] == 0:
            person['founder_role_now'] = holds_founder_role(person)
            person['founder_exit'] = founder_exit(person)

    rows = sorted(people.values(), key=lambda p: (p['name'].casefold(), p['id']))
    # JSON for the app: omit empty fields to keep the bundle small.
    compact = [{k: v for k, v in p.items() if v not in ('', None, [])} for p in rows]
    (SRC / 'people.json').write_text(json.dumps(compact, ensure_ascii=False, separators=(',', ':')) + '\n')

    out = ROOT / 'data' / 'people.csv'
    out.parent.mkdir(exist_ok=True)
    with out.open('w', newline='', encoding='utf-8-sig') as f:
        writer = csv.DictWriter(f, fieldnames=FIELDS)
        writer.writeheader()
        for p in rows:
            writer.writerow(p | {k: '; '.join(map(str, p[k])) for k in ('tags', 'supernova_keys', 'possible_connections')})

    counts = {}
    for p in rows:
        for t in p['tags']:
            counts[t] = counts.get(t, 0) + 1
    print(json.dumps(dict(people=len(rows), unmatched_campaign_rows=unmatched, locations_filled=applied, best_fit_researched=researched, photos=photos_added, business_research=business_rows, round2=round2_rows, enriched=enriched_rows, locations_from_enriched=relocated, tags=counts), indent=2))


if __name__ == '__main__':
    main()

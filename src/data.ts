// Single source for every tab: the merged, tagged people list built by scripts/merge_people.py.
import peopleJson from './people.json';

export type Person = {
  id: string;
  name?: string;
  linkedin_url?: string;
  tags: string[];
  company?: string;
  position?: string;
  connected_on?: string;
  connected_iso?: string;
  connected_year?: string;
  supernova_keys?: string[];
  job_title?: string;
  headline?: string;
  location?: string;
  location_raw?: string;
  primary_sector?: string;
  secondary_sector?: string;
  expertise_tags?: string;
  areas_of_expertise?: string;
  fit?: 0 | 1 | 2 | 3;
  fit_label?: string;
  fit_reason?: string;
  campaign_step?: string;
  possible_connections?: string[];
  /** Set when the location was filled in later, e.g. from a public LinkedIn profile. */
  location_source?: string;
  location_level?: string;
  location_confidence?: string;
  location_sources?: string;
  location_notes?: string;
  /** Local profile photo path under public/, e.g. lead-photos/jane-doe.jpg */
  photo?: string;
  /** Business research (Best fit leads): 'done' | 'not_found' */
  research_status?: string;
  companies_owned?: string;
  companies_owned_names?: string;
  personal_website?: string;
  company_website?: string;
  net_worth?: string;
  portfolio?: string;
  amount_invested?: string;
  funding_received?: string;
  research_sources?: string;
  research_confidence?: string;
  research_notes?: string;
  /** Round 2 research */
  exit_company?: string;
  exit_date?: string;
  exit_price?: string;
  current_project?: string;
  current_funding_received?: string;
  current_funding_invested?: string;
  round2_sources?: string;
  round2_confidence?: string;
  round2_notes?: string;
  current_title?: string;
  company_verified?: string;
  secondary_affiliation?: string;
  lead_category?: string;
  linkedin_status?: string;
  linkedin_followers?: string;
  education?: string;
  investment_stages?: string;
  investment_sectors?: string;
  typical_check_size?: string;
  notable_investments?: string;
  bio?: string;
  public_email?: string;
  company_email?: string;
  twitter_url?: string;
  crunchbase_url?: string;
  nfx_url?: string;
  vcsheet_url?: string;
  enrichment_sources?: string;
  enrichment_notes?: string;
  founder_role_now?: string;
  founder_exit?: string;
};

export const TAG = {
  connection: "Barry's connection",
  database: 'Supernova database',
  both: 'In both',
  outreach: 'Founder network (outreach)',
  campaign: 'People to connect with',
  nameMatch: 'Possible name match (review)',
  fund: 'Fund or VC',
} as const;

export const PEOPLE = peopleJson as Person[];

export const has = (person: Person, tag: string) => person.tags.includes(tag);
export const withTag = (tag: string) => PEOPLE.filter(person => has(person, tag));

export const CONNECTIONS = withTag(TAG.connection);
export const DATABASE = withTag(TAG.database);
export const OUTREACH = withTag(TAG.outreach);
export const CAMPAIGN = withTag(TAG.campaign);

export const COUNTS = {
  people: PEOPLE.length,
  connections: CONNECTIONS.length,
  database: DATABASE.length,
  outreach: OUTREACH.length,
  campaign: CAMPAIGN.length,
  confirmed: withTag(TAG.both).length,
  review: CONNECTIONS.filter(p => !has(p, TAG.database) && has(p, TAG.nameMatch)).length,
};

// ---- Lookups for profile pages ----

/** Approximates Python str.casefold() (lowercase, plus ß → ss and similar). */
const casefold = (s: string) => s.toLowerCase().replace(/ß/g, 'ss').replace(/ς/g, 'σ');

/** Same normalization as scripts/build_outreach.py profile_key(). */
export function profileKey(url = ''): string {
  let decoded = url;
  try { decoded = decodeURIComponent(url); } catch { /* keep raw */ }
  return casefold(decoded).match(/(?:linkedin\.com\/)?in\/([^/?#]+)/)?.[1]?.replace(/\/+$/, '') ?? '';
}

/** Same normalization as scripts/build_outreach.py name_key(). */
export function nameKey(name = ''): string {
  return casefold(name.normalize('NFKC')).replace(/[^\p{L}\p{N}_\s]/gu, '').split(/\s+/).filter(Boolean).join(' ');
}

export const BY_ID = new Map(PEOPLE.map(p => [p.id, p]));
const BY_NAME = new Map<string, Person[]>();
for (const p of PEOPLE) {
  const key = nameKey(p.name);
  if (key) BY_NAME.set(key, [...(BY_NAME.get(key) ?? []), p]);
}

export function findPerson(url = '', supernovaKey = ''): Person | undefined {
  return BY_ID.get(profileKey(url)) ?? (supernovaKey ? BY_ID.get('supernova:' + supernovaKey) : undefined);
}

export function sameName(person: Person): Person[] {
  return (BY_NAME.get(nameKey(person.name)) ?? []).filter(p => p.id !== person.id);
}

export const profileHref = (id: string) => '#person/' + encodeURIComponent(id);

export function personHref(url = '', supernovaKey = ''): string | undefined {
  const person = findPerson(url, supernovaKey);
  return person ? profileHref(person.id) : undefined;
}

// ---- Outreach status (shared with the Founder network tab) ----

export const STATUS_KEY = 'supernova-barry-warm-leads-status-v1';
export const STATUS_EVENT = 'supernova-status-change';
export const STATUSES = ['Not contacted', 'Message sent', 'Replied', 'Call booked', 'Not a fit'] as const;
export type OutreachStatus = (typeof STATUSES)[number];

export function readStatuses(): Record<string, OutreachStatus> {
  try {
    const parsed = JSON.parse(localStorage.getItem(STATUS_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function writeStatus(key: string, status: OutreachStatus) {
  const map = readStatuses();
  if (status === 'Not contacted') delete map[key];
  else map[key] = status;
  try { localStorage.setItem(STATUS_KEY, JSON.stringify(map)); } catch { /* storage blocked */ }
  window.dispatchEvent(new Event(STATUS_EVENT));
}

// ---- Best fit navigation ----

/** Best fit leads from the Founder network (not yet in Supernova), by name. */
export const BEST_FIT = OUTREACH.filter(p => p.fit === 0)
  .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));

/** Order the Best fit tab is currently showing, so detail pages can step through it. */
export const NAV = { bestFit: BEST_FIT.map(p => p.id) };

// ---- Country from a free-text location ----

const COUNTRY_ALIASES: Record<string, string> = {
  us: 'United States', usa: 'United States', 'united states': 'United States', 'united states of america': 'United States',
  'southeast us': 'United States', 'south florida': 'United States',
  uk: 'United Kingdom', 'united kingdom': 'United Kingdom', england: 'United Kingdom',
  'hong kong sar': 'Hong Kong',
  'north america': 'North America (no country)',
};

/** Country for a location like "Austin, Texas, USA (unverified)": last comma part, notes in brackets removed. */
export function countryOf(location = ''): string {
  const last = location.split(',').pop()?.replace(/\(.*?\)/g, '').trim() ?? '';
  if (!last) return '';
  return COUNTRY_ALIASES[last.toLowerCase()] ?? last;
}

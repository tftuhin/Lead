import { useEffect, useMemo, useState } from 'react';
import {
  BEST_FIT, NAV, STATUSES, countryOf, STATUS_EVENT, TAG, profileHref, readStatuses, writeStatus,
  type OutreachStatus, type Person,
} from './data';
import { Avatar, BackToTop, Button, Floating, Input, Metrics, Page, Section, Select, Status, Table, Text } from './ui';

/** Best fit leads from the Founder network (not yet in Supernova). */
const LEADS = BEST_FIT;

const CONFIDENCE_ORDER = ['High', 'Medium-High', 'Medium', 'Medium - conflicting', 'Low', 'Low - conflicting', 'None'];
const confidenceRank = (p: Person) => {
  const i = CONFIDENCE_ORDER.indexOf(p.location_confidence ?? '');
  return i === -1 ? CONFIDENCE_ORDER.length : i;
};
const NO_COUNTRY = 'No location yet';
const COUNTRY_COUNTS = new Map<string, number>();
for (const p of BEST_FIT) {
  const country = countryOf(p.location) || NO_COUNTRY;
  COUNTRY_COUNTS.set(country, (COUNTRY_COUNTS.get(country) ?? 0) + 1);
}
const COUNTRY_OPTIONS = [
  { value: 'All', label: `All countries (${BEST_FIT.length})` },
  ...[...COUNTRY_COUNTS.entries()]
    .filter(([country]) => country !== NO_COUNTRY)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([country, n]) => ({ value: country, label: `${country} (${n})` })),
  ...(COUNTRY_COUNTS.has(NO_COUNTRY) ? [{ value: NO_COUNTRY, label: `${NO_COUNTRY} (${COUNTRY_COUNTS.get(NO_COUNTRY)})` }] : []),
];

/** Role groups for the Position filter. A title can fall in more than one group. */
const ROLES: { value: string; test: RegExp }[] = [
  { value: 'Founder / Co-founder', test: /\bco[- ]?founder|\bfounder\b/i },
  { value: 'Managing Partner', test: /managing (general )?partner/i },
  { value: 'General Partner', test: /general partner|\bgp\b/i },
  { value: 'Founding Partner', test: /founding (general )?partner/i },
  { value: 'Venture / Operating Partner', test: /venture partner|operating partner/i },
  { value: 'Partner (other)', test: /\bpartner\b/i },
  { value: 'Principal', test: /principal/i },
  { value: 'CEO / President', test: /\bceo\b|chief executive|president/i },
  { value: 'Chair / Board member', test: /chair|board/i },
  { value: 'Investor / Angel / LP', test: /investor|angel|\blp\b|limited partner/i },
  { value: 'Advisor', test: /advis/i },
];
const SPECIFIC_PARTNER = /managing (general )?partner|general partner|\bgp\b|founding (general )?partner|venture partner|operating partner|limited partner/i;

function rolesOf(position = ''): string[] {
  const roles = ROLES.filter(r =>
    r.value === 'Partner (other)'
      // Plain "Partner" titles only: not the specific partner roles above, and not "partnerships".
      ? /\bpartner\b/i.test(position) && !SPECIFIC_PARTNER.test(position)
      : r.test.test(position),
  ).map(r => r.value);
  return roles.length ? roles : ['Other'];
}

/** "Companies owned" buckets from the business research. */
function ownedBucket(p: Person): string {
  if (!p.research_status) return 'Not researched yet';
  if (p.research_status === 'not_found') return 'Not found publicly';
  const n = Number.parseInt(p.companies_owned ?? '', 10);
  if (Number.isNaN(n)) return 'Not found publicly';
  if (n >= 3) return '3 or more';
  return String(n);
}
const OWNED_ORDER = ['3 or more', '2', '1', '0', 'Not found publicly', 'Not researched yet'];
const OWNED_LABEL: Record<string, string> = { '0': 'None (not a founder/owner)', '1': '1 company', '2': '2 companies' };
const OWNED_COUNTS = new Map<string, number>();
for (const p of BEST_FIT) OWNED_COUNTS.set(ownedBucket(p), (OWNED_COUNTS.get(ownedBucket(p)) ?? 0) + 1);
const OWNED_OPTIONS = [
  { value: 'All', label: `Any number (${BEST_FIT.length})` },
  ...OWNED_ORDER.filter(b => OWNED_COUNTS.has(b))
    .map(b => ({ value: b, label: `${OWNED_LABEL[b] ?? b} (${OWNED_COUNTS.get(b)})` })),
];

const ROLE_COUNTS = new Map<string, number>();
for (const p of BEST_FIT) for (const role of rolesOf(p.position)) ROLE_COUNTS.set(role, (ROLE_COUNTS.get(role) ?? 0) + 1);
const POSITION_OPTIONS = [
  { value: 'All', label: `All positions (${BEST_FIT.length})` },
  ...[...ROLES.map(r => r.value), 'Other']
    .filter(role => ROLE_COUNTS.has(role))
    .map(role => ({ value: role, label: `${role} (${ROLE_COUNTS.get(role)})` })),
];

/** Founder status: holds a founder/managing role now, and/or founded a company that was sold, merged or went public. */
const FOUNDER_FILTERS: { value: string; label: string; test: (p: Person) => boolean }[] = [
  { value: 'active', label: 'In a founder or managing role now', test: p => Boolean(p.founder_role_now) },
  { value: 'exited', label: 'Exited founders', test: p => Boolean(p.founder_exit) },
  { value: 'active-no-exit', label: 'Founder/managing role, no exit found', test: p => Boolean(p.founder_role_now) && !p.founder_exit },
  { value: 'exited-active', label: 'Exited founders, now in a founder/managing role', test: p => Boolean(p.founder_exit) && Boolean(p.founder_role_now) },
  { value: 'exited-only', label: 'Exited founders, no founder/managing role now', test: p => Boolean(p.founder_exit) && !p.founder_role_now },
  { value: 'neither', label: 'Neither (principal, partner, advisor, angel…)', test: p => !p.founder_role_now && !p.founder_exit },
];
const FOUNDER_OPTIONS = [
  { value: 'All', label: `Any (${BEST_FIT.length})` },
  ...FOUNDER_FILTERS.map(f => ({ value: f.value, label: `${f.label} (${BEST_FIT.filter(f.test).length})` })),
];

const SORT_OPTIONS = [
  { value: 'confidence', label: 'Best location confidence first' },
  { value: 'name', label: 'Name A–Z' },
  { value: 'company', label: 'Company' },
  { value: 'location', label: 'Location' },
  { value: 'newest', label: 'Newest connection' },
] as const;
type LocationFilter = 'all' | 'strong' | 'found' | 'weak' | 'missing';
type Sort = (typeof SORT_OPTIONS)[number]['value'];

function confidenceTone(confidence = ''): 'success' | 'warning' | undefined {
  if (/^(High|Medium-High)/.test(confidence)) return 'success';
  if (/Low|conflicting/.test(confidence)) return 'warning';
  return undefined;
}

function matchesLocation(p: Person, filter: LocationFilter) {
  const c = p.location_confidence ?? '';
  if (filter === 'strong') return Boolean(p.location) && /^(High|Medium-High)$/.test(c);
  if (filter === 'found') return Boolean(p.location);
  if (filter === 'weak') return Boolean(p.location) && /Low|conflicting/.test(c);
  if (filter === 'missing') return !p.location;
  return true;
}

function useStatuses(): Record<string, OutreachStatus> {
  const [map, setMap] = useState(readStatuses);
  useEffect(() => {
    const sync = () => setMap(readStatuses());
    window.addEventListener(STATUS_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(STATUS_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return map;
}

function OwnedCell({ p }: { p: Person }) {
  const bucket = ownedBucket(p);
  if (bucket === 'Not researched yet') return <span className="muted">Not researched yet</span>;
  if (bucket === 'Not found publicly') return <span className="muted">Not found</span>;
  return (
    <div className="owned-cell">
      <strong>{p.companies_owned}</strong>
      {p.companies_owned_names && <small>{p.companies_owned_names}</small>}
    </div>
  );
}

export default function BestFit() {
  const [query, setQuery] = useState('');
  const [country, setCountry] = useState('All');
  const [position, setPosition] = useState('All');
  const [owned, setOwned] = useState('All');
  const [founder, setFounder] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'All' | OutreachStatus>('All');
  const [fundOnly, setFundOnly] = useState(false);
  const [sort, setSort] = useState<Sort>('confidence');
  const statuses = useStatuses();
  const statusOf = (p: Person) => (p.linkedin_url && statuses[p.linkedin_url]) || 'Not contacted';

  const counts = useMemo(() => ({
    strong: LEADS.filter(p => matchesLocation(p, 'strong')).length,
    found: LEADS.filter(p => p.location).length,
    fund: LEADS.filter(p => p.tags.includes(TAG.fund)).length,
  }), []);
  const contacted = LEADS.filter(p => statusOf(p) !== 'Not contacted').length;

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return LEADS.filter(p =>
      (country === 'All' || (countryOf(p.location) || NO_COUNTRY) === country) &&
      (position === 'All' || rolesOf(p.position).includes(position)) &&
      (owned === 'All' || ownedBucket(p) === owned) &&
      (founder === 'All' || FOUNDER_FILTERS.find(f => f.value === founder)!.test(p)) &&
      (statusFilter === 'All' || statusOf(p) === statusFilter) &&
      (!fundOnly || p.tags.includes(TAG.fund)) &&
      (!needle || [p.name, p.position, p.company, p.location, p.fit_reason, p.location_notes]
        .some(v => v?.toLowerCase().includes(needle))),
    ).sort((a, b) => {
      const byName = (a.name ?? '').localeCompare(b.name ?? '');
      if (sort === 'company') return (a.company ?? '').localeCompare(b.company ?? '') || byName;
      if (sort === 'location') return (a.location || '~').localeCompare(b.location || '~') || byName;
      if (sort === 'newest') return (b.connected_iso ?? '').localeCompare(a.connected_iso ?? '') || byName;
      if (sort === 'confidence') return confidenceRank(a) - confidenceRank(b) || byName;
      return byName;
    });
    // statuses is read through statusOf
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, country, position, owned, founder, statusFilter, fundOnly, sort, statuses]);

  useEffect(() => {
    // Detail pages step through the list in the order shown here (falls back to all leads if filtered to none).
    NAV.bestFit = (rows.length ? rows : LEADS).map(p => p.id);
  }, [rows]);

  return (
    <Page title="Best fit leads" hideDirectoryBadge width="wide"
      summary="Barry’s connections with the strongest founder or investor signals in their title, who are not yet in Supernova.">
      <Metrics metrics={[
        { label: 'Best fit leads', value: LEADS.length.toLocaleString(), detail: `${counts.fund.toLocaleString()} at a fund or VC` },
        { label: 'Location found', value: counts.found.toLocaleString(), detail: `${counts.strong.toLocaleString()} with High or Medium-High confidence` },
        { label: 'Outreach started', value: contacted.toLocaleString(), detail: 'Marked in this browser' },
        { label: 'Not contacted', value: (LEADS.length - contacted).toLocaleString(), detail: 'Still to reach out to' },
      ]} />
      <Section heading="Leads" caption={rows.length ? `Showing ${rows.length.toLocaleString()} of ${LEADS.length.toLocaleString()}` : 'No matching leads'}>
        <div className="all-filters best-fit-filters">
          <Input label="Search" value={query} onChange={setQuery} placeholder="Name, title, company, location, or notes" />
          <Select label="Country" options={COUNTRY_OPTIONS} value={country} onChange={setCountry} />
          <Select label="Position" options={POSITION_OPTIONS} value={position} onChange={setPosition} />
          <Select label="Companies owned" options={OWNED_OPTIONS} value={owned} onChange={setOwned} />
          <Select label="Founder status" options={FOUNDER_OPTIONS} value={founder} onChange={setFounder} />
          <Select label="Outreach status" options={['All', ...STATUSES] as ('All' | OutreachStatus)[]} value={statusFilter} onChange={setStatusFilter} />
          <Select label="Sort by" options={SORT_OPTIONS} value={sort} onChange={setSort} />
        </div>
        <div className="database-toolbar">
          <label className="toggle"><input type="checkbox" checked={fundOnly} onChange={e => setFundOnly(e.target.checked)} />Only people at a fund or VC</label>
          <Button label="Clear filters" onClick={() => { setQuery(''); setCountry('All'); setPosition('All'); setOwned('All'); setFounder('All'); setStatusFilter('All'); setFundOnly(false); setSort('confidence'); }} />
        </div>
        {rows.length ? (
          <Table
            columns={['Name', 'Position', 'Company', 'Companies owned', 'Location', 'Why best fit', 'Connected', 'LinkedIn', 'Status']}
            rows={rows.map(p => [
              <div className="best-fit-person">
                <a className="avatar-link" href={profileHref(p.id)} aria-label={`Open details for ${p.name}`}>
                  <Avatar name={p.name || '?'} size={144} profileUrl={p.linkedin_url} />
                </a>
                <a className="person-link" href={profileHref(p.id)}>{p.name || 'Name unavailable'}</a>
              </div>,
              <div className="position-cell">
                <span>{p.position || '—'}</span>
                {p.founder_exit && <span title={p.founder_exit}><Status tone="success">Exited founder</Status></span>}
              </div>,
              p.tags.includes(TAG.fund) ? `${p.company || '—'} · Fund or VC` : p.company || '—',
              <OwnedCell p={p} />,
              p.location ? (
                <div className="location-cell">
                  <span>{p.location}</span>
                  {p.location_confidence && <Status tone={confidenceTone(p.location_confidence)}>{p.location_confidence}</Status>}
                </div>
              ) : <span className="muted">{p.location_confidence ? 'Not found' : '—'}</span>,
              p.fit_reason || '—',
              p.connected_on || '—',
              p.linkedin_url ? <a href={p.linkedin_url} target="_blank" rel="noopener noreferrer">Open profile ↗</a> : 'No profile',
              p.linkedin_url
                ? <Select options={STATUSES} value={statusOf(p)} onChange={value => writeStatus(p.linkedin_url!, value)} />
                : '—',
            ])}
          />
        ) : <Text>Try a wider search, or clear a filter.</Text>}
      </Section>
      <Floating><BackToTop /></Floating>
    </Page>
  );
}

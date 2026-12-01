import { useEffect, useMemo, useState } from 'react';
import { COUNTS, PEOPLE, TAG, profileHref, type Person } from './data';
import { Avatar, BackToTop, Button, Floating, Grid, Input, Metrics, Page, Section, Select, Status, Table, Text } from './ui';

const PAGE_SIZE = 100;
const TAG_ORDER = [TAG.connection, TAG.database, TAG.both, TAG.outreach, TAG.campaign, TAG.nameMatch, TAG.fund];
const TAG_TONE: Record<string, 'success' | 'warning' | undefined> = {
  [TAG.both]: 'success',
  [TAG.nameMatch]: 'warning',
};
const SOURCE_OPTIONS = [
  { value: 'all', label: 'All sources' },
  { value: 'conn-only', label: 'Only Barry’s connections' },
  { value: 'db-only', label: 'Only Supernova database' },
  { value: 'both', label: 'In both' },
] as const;
const SORT_OPTIONS = [
  { value: 'name', label: 'Name A–Z' },
  { value: 'newest', label: 'Newest connection' },
  { value: 'fit', label: 'Best fit first' },
  { value: 'company', label: 'Company' },
] as const;
type Source = (typeof SOURCE_OPTIONS)[number]['value'];
type Sort = (typeof SORT_OPTIONS)[number]['value'];

const role = (p: Person) => p.position || p.job_title || p.headline || '';
const tagCount = (tag: string) => PEOPLE.filter(p => p.tags.includes(tag)).length;

function matchesSource(p: Person, source: Source) {
  const inConn = p.tags.includes(TAG.connection);
  const inDb = p.tags.includes(TAG.database);
  if (source === 'conn-only') return inConn && !inDb;
  if (source === 'db-only') return inDb && !inConn;
  if (source === 'both') return inConn && inDb;
  return true;
}

export default function AllPeople() {
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<Source>('all');
  const [tag, setTag] = useState('All tags');
  const [sort, setSort] = useState<Sort>('name');
  const [page, setPage] = useState(0);

  const tagOptions = useMemo(
    () => [{ value: 'All tags', label: 'All tags' }, ...TAG_ORDER.map(t => ({ value: t, label: `${t} (${tagCount(t).toLocaleString()})` }))],
    [],
  );

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = PEOPLE.filter(p =>
      matchesSource(p, source) &&
      (tag === 'All tags' || p.tags.includes(tag)) &&
      (!needle || [p.name, p.position, p.company, p.job_title, p.headline, p.location, p.primary_sector, p.tags.join(' ')]
        .some(v => v?.toLowerCase().includes(needle))),
    );
    return list.sort((a, b) => {
      const byName = (a.name ?? '').localeCompare(b.name ?? '');
      if (sort === 'newest') return (b.connected_iso ?? '').localeCompare(a.connected_iso ?? '') || byName;
      if (sort === 'fit') return (a.fit ?? 9) - (b.fit ?? 9) || byName;
      if (sort === 'company') return (a.company ?? '').localeCompare(b.company ?? '') || byName;
      return byName;
    });
  }, [query, source, tag, sort]);

  useEffect(() => { setPage(0); }, [query, source, tag, sort]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const start = safePage * PAGE_SIZE;
  const visible = rows.slice(start, start + PAGE_SIZE);

  return (
    <Page title="All people" hideDirectoryBadge width="wide"
      summary="Every list merged into one: Barry’s LinkedIn connections and the Supernova database, matched by LinkedIn profile. Tags show which lists each person is on.">
      <Metrics metrics={[
        { label: 'Unique people', value: COUNTS.people.toLocaleString(), detail: 'After merging both sources' },
        { label: 'Barry’s connections', value: COUNTS.connections.toLocaleString(), detail: `${(COUNTS.connections - COUNTS.confirmed).toLocaleString()} only in connections` },
        { label: 'Supernova database', value: COUNTS.database.toLocaleString(), detail: `${(COUNTS.database - COUNTS.confirmed).toLocaleString()} only in Supernova` },
        { label: 'In both', value: COUNTS.confirmed.toLocaleString(), detail: 'Same LinkedIn profile in both sources' },
      ]} />
      <Section heading="Everyone" caption={rows.length ? `Showing ${start + 1}–${start + visible.length} of ${rows.length.toLocaleString()}` : 'No matching people'}>
        <div className="all-filters">
          <Input label="Search" value={query} onChange={setQuery} placeholder="Name, role, company, location, or tag" />
          <Select label="Source" options={SOURCE_OPTIONS} value={source} onChange={setSource} />
          <Select label="Tag" options={tagOptions} value={tag} onChange={setTag} />
          <Select label="Sort by" options={SORT_OPTIONS} value={sort} onChange={setSort} />
        </div>
        <div className="database-toolbar">
          <Button label="Clear filters" onClick={() => { setQuery(''); setSource('all'); setTag('All tags'); setSort('name'); }} />
        </div>
        {visible.length ? (
          <Table
            columns={['Name', 'Lists', 'Role', 'Company', 'Location', 'Fit', 'Connected', 'LinkedIn']}
            rows={visible.map(p => [
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <Avatar name={p.name || '?'} size={36} profileUrl={p.linkedin_url} />
                <a className="person-link" href={profileHref(p.id)}>{p.name || 'Name unavailable'}</a>
              </div>,
              <div className="tag-list">{TAG_ORDER.filter(t => p.tags.includes(t)).map(t => <Status key={t} tone={TAG_TONE[t]}>{t}</Status>)}</div>,
              role(p) || '—',
              p.company || '—',
              p.location || '—',
              p.fit_label || '—',
              p.connected_on || '—',
              p.linkedin_url ? <a href={p.linkedin_url} target="_blank" rel="noopener noreferrer">Open profile ↗</a> : 'No profile',
            ])}
          />
        ) : <Text>Try a wider search, or clear a filter.</Text>}
        <Grid columns={3}>
          <Button label="Previous" onClick={() => setPage(p => Math.max(0, p - 1))} disabled={safePage <= 0} />
          <Text>Page {safePage + 1} of {pageCount}</Text>
          <Button label="Next" onClick={() => setPage(p => Math.min(pageCount - 1, p + 1))} disabled={safePage >= pageCount - 1} />
        </Grid>
      </Section>
      <Floating><BackToTop /></Floating>
    </Page>
  );
}

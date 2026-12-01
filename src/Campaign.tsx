import { useMemo, useState } from 'react';
import { CAMPAIGN, profileHref } from './data';
const campaign = CAMPAIGN.map(p => ({ id: p.id, name: p.name ?? '', role: p.job_title || p.headline || '', location: p.location ?? '', url: p.linkedin_url ?? '', step: p.campaign_step ?? '', possible: p.possible_connections ?? [] }));
import photoCredits from './campaign-photo-credits.json';
import { Input, Page, Section, Select, Table, Text } from './ui';

type CampaignPerson = { id: string; name: string; role: string; location: string; url: string; step: string; possible: string[] };
const steps = ['All steps', 'Ready for profile check', 'Check identity', 'Find profile'];
const columns = ['Name', 'Role', 'Location', 'Next step', 'LinkedIn profile', 'Possible existing connection'];

type PhotoCredit = { source: string; credit: string; license: string };
const credits: Record<string, PhotoCredit> = photoCredits;

function photoKey(person: CampaignPerson) {
  return person.url.toLowerCase().match(/linkedin\.com\/in\/([^/?#]+)/)?.[1] ?? '';
}

const people: CampaignPerson[] = [...campaign].sort((first, second) =>
  Number(Boolean(credits[photoKey(second)])) - Number(Boolean(credits[photoKey(first)]))
);

function CampaignName({ person }: { person: CampaignPerson }) {
  const key = photoKey(person);
  const photo = credits[key];
  const initials = person.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('');
  return (
    <div className="campaign-name">
      {photo ? (
        <a href={photo.source} target="_blank" rel="noopener noreferrer">
          <img src={`./campaign-portraits/${key}.jpg`} width="48" height="48" alt={`Photo of ${person.name}`} />
        </a>
      ) : <span className="avatar" aria-hidden="true">{initials}</span>}
      <a className="person-link" href={profileHref(person.id)}>{person.name}</a>
    </div>
  );
}

export default function Campaign() {
  const [search, setSearch] = useState('');
  const [onlyPhotos, setOnlyPhotos] = useState(false);
  const [step, setStep] = useState(steps[0]);
  const matches = useMemo(() => {
    const query = search.trim().toLowerCase();
    return people.filter(person =>
      (!onlyPhotos || Boolean(credits[photoKey(person)])) &&
      (step === 'All steps' || person.step === step) &&
      [person.name, person.role, person.location].some(value => value.toLowerCase().includes(query))
    );
  }, [search, step, onlyPhotos]);

  return (
    <Page title="People to connect with" minimalBranding
      summary="These Supernova records have no matching LinkedIn URL in Barry’s export.">
      <Section heading="Connection campaign" caption={matches.length.toLocaleString() + ' of ' + people.length.toLocaleString()}>
        <div className="campaign-filters">
          <Input label="Search people" placeholder="Name, role, or location" value={search} onChange={setSearch}/>
          <Select label="Next step" options={steps} value={step} onChange={setStep}/>
        </div>
        <label className="toggle"><input type="checkbox" checked={onlyPhotos} onChange={e => setOnlyPhotos(e.target.checked)} />With photo ({Object.keys(credits).length})</label>
        {matches.length ? <Table columns={columns} rows={matches.map(person => [
          <CampaignName person={person}/>, person.role || '—', person.location || '—', person.step,
          person.url ? <a href={person.url} target="_blank" rel="noopener noreferrer">Open profile ↗</a> : 'Profile needed',
          person.possible.length ? person.possible.map((url, i) =>
            <div key={url}><a href={url} target="_blank" rel="noopener noreferrer">Compare profile {person.possible.length > 1 ? i + 1 : ''} ↗</a></div>
          ) : '—'
        ])}/> : <Text>No people match this search.</Text>}
      </Section>
      <a href="./photo-credits.html">Photo credits</a>
    </Page>
  );
}

import { useEffect, useState, type ReactNode } from 'react';
import {
  BY_ID, NAV, STATUSES, STATUS_EVENT, TAG, countryOf, findPerson, profileHref, readStatuses, sameName, writeStatus,
  type OutreachStatus, type Person,
} from './data';
import { Avatar, Select, Status } from './ui';

const TAG_ORDER = [TAG.connection, TAG.database, TAG.both, TAG.outreach, TAG.campaign, TAG.nameMatch, TAG.fund];
const TAG_TONE: Record<string, 'success' | 'warning' | undefined> = { [TAG.both]: 'success', [TAG.nameMatch]: 'warning' };
const FIT_TONE = ['success', 'warning', undefined, undefined] as const;

const confidenceTone = (c = ''): 'success' | 'warning' | undefined =>
  /^(High|Medium-High)/.test(c) ? 'success' : /Low|conflicting/.test(c) ? 'warning' : undefined;

/** Split "a; b; c" research strings into list items. */
const items = (value?: string) => (value ?? '').split(/;\s+/).map(s => s.trim()).filter(Boolean);

function urlOf(value?: string) {
  return value?.match(/https?:\/\/\S+/)?.[0];
}
function mails(value?: string) {
  const list = (value ?? '').split(/;\s*/).filter(e => e.includes('@'));
  if (!list.length) return undefined;
  return <>{list.map((e, i) => <span key={e}>{i > 0 && ', '}<a href={`mailto:${e}`}>{e}</a></span>)}</>;
}
const prettyUrl = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

/* ---------- small building blocks ---------- */

function Card({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return <section className={`pcard ${className}`}><h2>{title}</h2>{children}</section>;
}

/** Label/value rows; rows with no value are hidden. */
function Rows({ rows }: { rows: [string, ReactNode][] }) {
  const shown = rows.filter(([, v]) => v !== undefined && v !== null && v !== '');
  if (!shown.length) return null;
  return (
    <dl className="prows">
      {shown.map(([label, value]) => (
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  );
}

function Block({ label, children }: { label: string; children: ReactNode }) {
  return <div className="pblock"><h3>{label}</h3>{children}</div>;
}

function List({ value }: { value?: string }) {
  const list = items(value);
  if (!list.length) return null;
  if (list.length === 1) return <p className="ptext">{list[0]}</p>;
  return <ul className="plist">{list.map(i => <li key={i}>{i}</li>)}</ul>;
}

function Stat({ label, value, detail, tone }: { label: string; value: ReactNode; detail?: ReactNode; tone?: string }) {
  return (
    <div className={`pstat ${tone ?? ''}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </div>
  );
}

function PersonLink({ person }: { person: Person }) {
  const role = person.position || person.job_title || person.headline;
  return (
    <a className="profile-related" href={profileHref(person.id)}>
      <Avatar name={person.name || '?'} size={36} profileUrl={person.linkedin_url} />
      <span>
        <strong>{person.name || 'Name unavailable'}</strong>
        <small>{[role, person.company].filter(Boolean).join(' · ') || person.tags.join(', ')}</small>
      </span>
    </a>
  );
}

function OutreachStatusField({ statusKey }: { statusKey: string }) {
  const [status, setStatus] = useState<OutreachStatus>(() => readStatuses()[statusKey] ?? 'Not contacted');
  useEffect(() => {
    const sync = () => setStatus(readStatuses()[statusKey] ?? 'Not contacted');
    sync();
    window.addEventListener(STATUS_EVENT, sync);
    return () => window.removeEventListener(STATUS_EVENT, sync);
  }, [statusKey]);
  return (
    <Select label="Outreach status" options={STATUSES} value={status}
      onChange={value => { setStatus(value); writeStatus(statusKey, value); }} />
  );
}

function PhotoPopup({ src, name, onClose }: { src: string; name: string; onClose: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = ''; };
  }, [onClose]);
  return (
    <div className="photo-popup" role="dialog" aria-modal="true" aria-label={`Photo of ${name}`} onClick={onClose}>
      <figure onClick={e => e.stopPropagation()}>
        <button className="photo-popup-close" onClick={onClose} aria-label="Close photo" autoFocus>×</button>
        <img src={src} alt={name} />
        {name && <figcaption>{name}</figcaption>}
      </figure>
    </div>
  );
}

/* ---------- page ---------- */

export default function Profile({ id, backTab, backLabel }: { id: string; backTab: string; backLabel: string }) {
  const person = BY_ID.get(id);
  const [zoom, setZoom] = useState('');
  useEffect(() => { setZoom(''); }, [id]);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [id]);

  const back = (
    <button className="profile-back" onClick={() => { location.hash = backTab; }}>
      ← Back to {backLabel}
    </button>
  );

  if (!person) {
    return <main>{back}<h1>Profile not found</h1><p className="summary">No one in the merged list has this ID.</p></main>;
  }

  const isBestFit = person.fit === 0 && person.tags.includes(TAG.outreach);
  const order = NAV.bestFit;
  const index = isBestFit ? order.indexOf(person.id) : -1;
  const prevId = index > 0 ? order[index - 1] : undefined;
  const nextId = index >= 0 && index < order.length - 1 ? order[index + 1] : undefined;

  const inConn = person.tags.includes(TAG.connection);
  const inDb = person.tags.includes(TAG.database);
  const role = person.position || person.job_title || person.headline;
  const possible = (person.possible_connections ?? []).map(url => findPerson(url)).filter((p): p is Person => Boolean(p));
  const related = [...possible, ...sameName(person).filter(p => !possible.includes(p))];
  const fit = person.fit;
  const researched = person.research_status === 'done';
  const companyUrl = urlOf(person.company_website);
  const personalUrl = urlOf(person.personal_website);
  const country = countryOf(person.location);
  const owned = items(person.companies_owned_names);

  const stats: ReactNode[] = [];
  if (fit !== undefined) {
    stats.push(<Stat key="fit" label="Fit" value={person.fit_label} tone={FIT_TONE[fit]} />);
  }
  if (researched && person.companies_owned) {
    stats.push(<Stat key="owned" label="Companies owned" value={person.companies_owned}
      detail={person.companies_owned === '0' ? 'Not a founder or owner' : undefined} />);
  }
  if (person.location || person.location_confidence) {
    stats.push(<Stat key="loc" label="Country" value={country || 'Unknown'}
      detail={person.location_confidence ? `${person.location_confidence} confidence` : undefined}
      tone={confidenceTone(person.location_confidence)} />);
  }
  if (person.connected_on) {
    stats.push(<Stat key="conn" label="Connected" value={person.connected_on} detail="Barry’s LinkedIn" />);
  }

  return (
    <main className="profile-page">
      {zoom && <PhotoPopup src={zoom} name={person.name || ''} onClose={() => setZoom('')} />}
      <div className="profile-nav">
        {back}
        {index >= 0 && (
          <div className="profile-stepper">
            {prevId ? <a href={profileHref(prevId)}>← Previous</a> : <span className="muted">← Previous</span>}
            <span>Best fit lead {index + 1} of {order.length}</span>
            {nextId ? <a href={profileHref(nextId)}>Next →</a> : <span className="muted">Next →</span>}
          </div>
        )}
      </div>

      {/* Hero */}
      <header className="phero">
        <div className="phero-photo" onClickCapture={e => {
          const img = e.currentTarget.querySelector('img');
          if (!img) return;  // no photo, only initials
          e.preventDefault();
          setZoom(img.currentSrc || img.src);
        }}>
          <Avatar name={person.name || '?'} size={isBestFit ? 168 : 120} profileUrl={person.linkedin_url} />
        </div>
        <div className="phero-main">
          <div className="phero-kicker">{isBestFit ? 'Best fit lead' : 'Lead profile'}</div>
          <h1>{person.name || 'Name unavailable'}</h1>
          {role && <p className="phero-role">{role}{person.company ? <> at <strong>{person.company}</strong></> : null}</p>}
          {person.current_title && person.company_verified && (person.current_title !== role || person.company_verified !== person.company) && (
            <p className="phero-now">Now: {person.current_title} · {person.company_verified}</p>
          )}
          {person.location && <p className="phero-loc">📍 {person.location}</p>}
          <div className="tag-list">
            {person.lead_category && <Status tone="success">{person.lead_category}</Status>}
            {person.founder_exit && <span title={person.founder_exit}><Status tone="success">Exited founder</Status></span>}
            {TAG_ORDER.filter(t => person.tags.includes(t)).map(t => <Status key={t} tone={TAG_TONE[t]}>{t}</Status>)}
          </div>
          <div className="phero-actions">
            {person.linkedin_url && (
              <a className="pbtn primary" href={person.linkedin_url} target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>
            )}
            {companyUrl && <a className="pbtn" href={companyUrl} target="_blank" rel="noopener noreferrer">{prettyUrl(companyUrl)} ↗</a>}
            {personalUrl && <a className="pbtn" href={personalUrl} target="_blank" rel="noopener noreferrer">Personal site ↗</a>}
          </div>
        </div>
        {person.tags.includes(TAG.outreach) && person.linkedin_url && (
          <div className="phero-status"><OutreachStatusField statusKey={person.linkedin_url} /></div>
        )}
      </header>

      {stats.length > 0 && <div className="pstats">{stats}</div>}

      {person.linkedin_status === '404_or_renamed' && (
        <p className="pwarn">This LinkedIn link no longer opens (removed or renamed). Search LinkedIn for the person by name.</p>
      )}

      <div className="playout">
        {/* Main column */}
        <div className="pmain">
          {(person.bio || person.education) && (
            <Card title="About">
              {person.bio && <p className="ptext">{person.bio}</p>}
              <Rows rows={[
                ['Education', person.education],
                ['Also with', person.secondary_affiliation],
                ['LinkedIn followers', person.linkedin_followers?.replace(/ followers$/, '')],
              ]} />
            </Card>
          )}

          {(person.investment_stages || person.investment_sectors || person.typical_check_size || person.notable_investments) && (
            <Card title="Investing profile">
              <Rows rows={[
                ['Stages', person.investment_stages],
                ['Typical check', person.typical_check_size],
                ['Notable investments', person.notable_investments],
              ]} />
              {person.investment_sectors && (
                <Block label="Sectors">
                  <div className="pchips">
                    {[...new Set(person.investment_sectors.split(/,\s*/).filter(Boolean))].map(s => <span key={s} className="pchip">{s}</span>)}
                  </div>
                </Block>
              )}
            </Card>
          )}

          {researched && (
            <Card title="Business">
              {owned.length > 0 && (
                <Block label="Companies owned or founded">
                  <ul className="powned">{owned.map(o => <li key={o}>{o}</li>)}</ul>
                </Block>
              )}
              {person.funding_received && <Block label="Investment received"><List value={person.funding_received} /></Block>}
              {person.portfolio && <Block label="Investment portfolio"><List value={person.portfolio} /></Block>}
              {person.amount_invested && <Block label="How much they invested"><List value={person.amount_invested} /></Block>}
              {person.net_worth && <Block label="Net worth"><p className="ptext">{person.net_worth}</p></Block>}
              {person.research_notes && <Block label="Notes"><p className="ptext">{person.research_notes}</p></Block>}
            </Card>
          )}
          {(person.exit_company || person.current_project) && (
            <Card title="Exits & what they do now">
              {person.exit_company && (
                <div className="pexit">
                  <div className="pexit-head">
                    <span className="pexit-label">Exit</span>
                    {person.exit_date && <span className="pexit-date">{person.exit_date}</span>}
                  </div>
                  <p className="pexit-company">{person.exit_company}</p>
                  {person.exit_price && <p className="pexit-price">{person.exit_price}</p>}
                </div>
              )}
              {person.current_project && <Block label="Current project"><p className="ptext">{person.current_project}</p></Block>}
              {person.current_funding_received && <Block label="Funding received (current)"><List value={person.current_funding_received} /></Block>}
              {person.current_funding_invested && <Block label="Currently investing"><List value={person.current_funding_invested} /></Block>}
              {person.round2_notes && <Block label="Notes"><p className="ptext">{person.round2_notes}</p></Block>}
            </Card>
          )}

          {person.research_status === 'not_found' && (
            <Card title="Business"><p className="ptext muted">{person.research_notes || 'No public information found.'}</p></Card>
          )}

          {person.fit_reason && (
            <Card title="Why this fit">
              <p className="ptext">{person.fit_reason}</p>
            </Card>
          )}

          {inDb && (
            <Card title="Supernova profile">
              {person.headline && <p className="pheadline">{person.headline}</p>}
              <Rows rows={[
                ['Job title', person.job_title],
                ['Location', person.location_raw],
                ['Sectors', [person.primary_sector, person.secondary_sector].filter(Boolean).join(' · ')],
                ['Expertise tags', person.expertise_tags],
              ]} />
              {person.areas_of_expertise && (
                <Block label="Areas of expertise">
                  <div className="pchips">
                    {person.areas_of_expertise.split(/;\s*/).filter(Boolean).map(a => <span key={a} className="pchip">{a}</span>)}
                  </div>
                </Block>
              )}
            </Card>
          )}
        </div>

        {/* Sidebar */}
        <aside className="pside">
          {(person.public_email || person.company_email || person.twitter_url || person.crunchbase_url || person.nfx_url || person.vcsheet_url) && (
            <Card title="Contact & links">
              <Rows rows={[
                ['Email', mails(person.public_email)],
                ['Company email', mails(person.company_email)],
              ]} />
              <div className="plinks">
                {([['X / Twitter', person.twitter_url], ['Crunchbase', person.crunchbase_url],
                  ['NFX Signal', person.nfx_url], ['VCSheet', person.vcsheet_url]] as [string, string | undefined][])
                  .filter(([, url]) => url)
                  .map(([label, url]) => <a key={label} className="pbtn" href={url} target="_blank" rel="noopener noreferrer">{label} ↗</a>)}
              </div>
            </Card>
          )}

          {inConn && (
            <Card title="Barry’s connection">
              <Rows rows={[
                ['Position', person.position],
                ['Company', person.company],
                ['Connected', person.connected_on],
              ]} />
            </Card>
          )}

          {person.tags.includes(TAG.campaign) && (
            <Card title="Connection campaign">
              <Rows rows={[['Next step', person.campaign_step]]} />
              <p className="ptext muted">No matching profile in Barry’s LinkedIn export.</p>
            </Card>
          )}

          {(person.location || person.location_confidence) && (
            <Card title="Location">
              <Rows rows={[
                ['Location', person.location || 'Not found'],
                ['Confidence', person.location_confidence
                  ? <Status tone={confidenceTone(person.location_confidence)}>{person.location_confidence}</Status>
                  : undefined],
                ['Based on', person.location_level],
                ['Source', person.location_source],
              ]} />
              {person.location_notes && <p className="ptext small">{person.location_notes}</p>}
            </Card>
          )}

          {(person.research_sources || person.location_sources || person.round2_sources || person.enrichment_sources) && (
            <Card title="Sources" className="psources">
              {person.research_confidence && (
                <p className="psource-conf">Research confidence <Status tone={confidenceTone(person.research_confidence)}>{person.research_confidence}</Status></p>
              )}
              {person.research_sources && (
                <Block label="Business research">
                  <div className="pchips">{person.research_sources.split(/;\s*/).filter(Boolean).map(s => <span key={s} className="pchip subtle">{s}</span>)}</div>
                </Block>
              )}
              {person.round2_sources && (
                <Block label="Exits & current">
                  <div className="pchips">{person.round2_sources.split(/;\s*/).filter(Boolean).map(s => <span key={s} className="pchip subtle">{s}</span>)}</div>
                </Block>
              )}
              {person.location_sources && (
                <Block label="Location research"><p className="ptext small">{person.location_sources}</p></Block>
              )}
              {person.enrichment_sources && (
                <Block label="Enriched lead data">
                  <div className="pchips">{[...new Set(person.enrichment_sources.split(/;\s*/).filter(Boolean))].map(s => <span key={s} className="pchip subtle">{s}</span>)}</div>
                  {person.enrichment_notes && <p className="ptext small">{person.enrichment_notes}</p>}
                </Block>
              )}
            </Card>
          )}

          {related.length > 0 && (
            <Card title="Possibly the same person">
              <p className="ptext small muted">Same name, different LinkedIn profile.</p>
              <div className="profile-related-list">
                {related.map(p => <PersonLink key={p.id} person={p} />)}
              </div>
            </Card>
          )}

          {inDb && person.supernova_keys?.length ? (
            <p className="precord">Supernova record {person.supernova_keys.join(', ')}</p>
          ) : null}
        </aside>
      </div>
    </main>
  );
}

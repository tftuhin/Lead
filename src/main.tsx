import {createRoot} from 'react-dom/client';
import {useState,useEffect,useRef,lazy,Suspense} from 'react';
import App from './App';
import { BY_ID, COUNTS, OUTREACH, TAG } from './data';
const Database=lazy(()=>import('./Database'));
const Connections=lazy(()=>import('./Connections'));
const Campaign = lazy(() => import('./Campaign'));
const AllPeople = lazy(() => import('./AllPeople'));
const Profile = lazy(() => import('./Profile'));
const BestFit = lazy(() => import('./BestFit'));
import './style.css';
const tabs = [
  { id: 'best-fit', label: `Best fit · ${OUTREACH.filter(p => p.fit === 0).length.toLocaleString()}` },
  { id: 'campaign', label: `People to connect with · ${COUNTS.campaign.toLocaleString()}` },
  { id: 'founders', label: `Founder network · ${COUNTS.outreach.toLocaleString()}` },
  { id: 'database', label: `Supernova database · ${COUNTS.database.toLocaleString()}` },
  { id: 'connections', label: `Barry’s connections · ${COUNTS.connections.toLocaleString()}` },
  { id: 'all', label: `All people · ${COUNTS.people.toLocaleString()}` },
];

type Route = { tab: string; personId?: string };

function currentRoute(): Route {
  const hash = location.hash.slice(1);
  if (hash.startsWith('person/')) {
    let personId = hash.slice('person/'.length);
    try { personId = decodeURIComponent(personId); } catch { /* keep raw */ }
    return { tab: 'person', personId };
  }
  return { tab: tabs.find(tab => tab.id === hash)?.id ?? tabs[0].id };
}

const TAB_CLASS: Record<string, string> = {
  campaign: 'database-page',
  database: 'database-page',
  connections: 'database-page connections-page',
  all: 'all-page',
  'best-fit': 'all-page best-fit-page',
};

function TabBody({ id }: { id: string }) {
  if (id === 'founders') return <App />;
  if (id === 'campaign') return <Campaign />;
  if (id === 'database') return <Database />;
  if (id === 'connections') return <Connections />;
  if (id === 'best-fit') return <BestFit />;
  return <AllPeople />;
}

function Directory() {
  const [route, setRoute] = useState(currentRoute);
  // Keep every tab you have opened mounted, so filters, paging and scroll survive a trip to a profile.
  const [visited, setVisited] = useState<string[]>(() => ['founders', currentRoute().tab]);
  // The list a profile was opened from. On a fresh load of a profile, Best fit leads belong to the Best fit tab.
  const [lastTab, setLastTab] = useState(() => {
    const r = currentRoute();
    if (r.tab !== 'person') return r.tab;
    const p = BY_ID.get(r.personId ?? '');
    return p?.fit === 0 && p.tags.includes(TAG.outreach) ? 'best-fit' : 'all';
  });
  const scroll = useRef<Record<string, number>>({});

  useEffect(() => {
    const change = () => {
      scroll.current[route.tab] = window.scrollY;
      setRoute(currentRoute());
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, [route.tab]);

  useEffect(() => {
    if (route.tab === 'person') return;
    setLastTab(route.tab);
    setVisited(v => (v.includes(route.tab) ? v : [...v, route.tab]));
    requestAnimationFrame(() => window.scrollTo({ top: scroll.current[route.tab] ?? 0 }));
  }, [route.tab]);

  const openTab = (id: string) => {
    scroll.current[route.tab] = window.scrollY;
    history.pushState(null, '', '#' + id);
    setRoute({ tab: id });
  };

  return (
    <>
      <nav className="directory-tabs" aria-label="Lead lists">
        {tabs.map(t => (
          <button key={t.id} aria-current={route.tab === t.id ? 'page' : undefined}
            className={route.tab === 'person' && lastTab === t.id ? 'tab-parent' : undefined}
            onClick={() => openTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>
      <Suspense fallback={<p className="loading-directory">Loading…</p>}>
        {tabs.filter(t => visited.includes(t.id)).map(t => (
          <div key={t.id} className={TAB_CLASS[t.id]} hidden={route.tab !== t.id}>
            <TabBody id={t.id} />
          </div>
        ))}
        {route.tab === 'person' && route.personId !== undefined && <Profile id={route.personId} backTab={lastTab} backLabel={tabs.find(t => t.id === lastTab)?.label.split(' · ')[0] ?? 'list'} />}
      </Suspense>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<Directory />);

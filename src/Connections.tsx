import {useMemo,useState} from 'react';
import {CONNECTIONS,personHref} from './data';
const data=CONNECTIONS.map(p=>({name:p.name??'',url:p.linkedin_url??'',company:p.company??'',position:p.position??'',connected:p.connected_on??'',iso:p.connected_iso??'',year:p.connected_year??''}));
import {Avatar,Page,Metrics,Section,Input,Select,Grid,Text,Button,Table,BackToTop,Floating} from './ui';
export default function Connections(){
 const [query,setQuery]=useState(''),[year,setYear]=useState('All'),[sort,setSort]=useState('newest');
 const years=useMemo(()=>['All',...new Set(data.map(r=>r.year).filter(Boolean))].sort((a,b)=>a==='All'?-1:b==='All'?1:b.localeCompare(a)),[]);
 const rows=useMemo(()=>data.filter(r=>(year==='All'||r.year===year)&&`${r.name} ${r.company} ${r.position}`.toLowerCase().includes(query.toLowerCase().trim())).sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):sort==='company'?a.company.localeCompare(b.company)||a.name.localeCompare(b.name):sort==='oldest'?a.iso.localeCompare(b.iso)||a.name.localeCompare(b.name):b.iso.localeCompare(a.iso)||a.name.localeCompare(b.name)),[query,year,sort]);
 return <Page title="Barry’s LinkedIn connections" hideDirectoryBadge width="wide">
 <Metrics metrics={[{label:'Connections',value:data.length.toLocaleString(),detail:'All identifiable people in the supplied export'},{label:'Companies',value:new Set(data.map(r=>r.company.trim().toLowerCase()).filter(Boolean)).size.toLocaleString(),detail:'Distinct company names in the source'}]}/>
 <Section heading="Explore connections" caption={`Showing all ${rows.length.toLocaleString()} connections`}>
 <Grid columns={3}><Input label="Search connections" value={query} onChange={setQuery} placeholder="Name, company, or position"/><Select label="Connection year" options={years} value={year} onChange={setYear}/><Select label="Sort connections" options={[{value:'newest',label:'Newest connection'},{value:'oldest',label:'Oldest connection'},{value:'name',label:'Name A–Z'},{value:'company',label:'Company A–Z'}]} value={sort} onChange={setSort}/></Grid>
 <div className="database-toolbar"><Button label="Clear connection filters" onClick={()=>{setQuery('');setYear('All');setSort('newest')}}/></div>
 {rows.length?<Table columns={['Name','Position','Company','Connected on','LinkedIn']} rows={rows.map(r=>[<div style={{display:'flex',gap:10,alignItems:'center'}}><Avatar name={r.name||'?'} size={36} profileUrl={r.url}/><a className="person-link" href={personHref(r.url)}>{r.name||'Name unavailable'}</a></div>,r.position||'—',r.company||'—',r.connected||'—',<a href={r.url} target="_blank" rel="noopener noreferrer">Open profile ↗</a>])}/>:<Text>No matching connections. Try another search or clear the filters.</Text>}
 </Section><Section heading="About this export"><Text>The source contains 7,648 rows. The 120 rows without a name, profile, company, or position are omitted. All 7,528 identifiable connections are included.</Text></Section><Floating><BackToTop/></Floating>
 </Page>
}

import {useMemo,useState} from 'react';
import {DATABASE,personHref} from './data';
const data=DATABASE.map(p=>({name:p.name??'',headline:p.headline??'',job_title:p.job_title??'',location:p.location??'',primary_economic_sector:p.primary_sector??'',secondary_economic_sector:p.secondary_sector??'',expertise_tags:p.expertise_tags??'',areas_of_expertise:p.areas_of_expertise??'',linkedin_url:p.linkedin_url??'',key:p.supernova_keys?.[0]??''}));
import {Avatar,Page,Section,Input,Select,Grid,Text,Button,Table} from './ui';
export default function Database(){
 const [query,setQuery]=useState(''),[location,setLocation]=useState('All'),[sector,setSector]=useState('All');
 const locations=useMemo(()=>['All',...new Set(data.map(r=>r.location).filter(Boolean))].sort((a,b)=>a==='All'?-1:b==='All'?1:a.localeCompare(b)),[]);
 const sectors=useMemo(()=>['All',...new Set(data.map(r=>r.primary_economic_sector).filter(Boolean))].sort((a,b)=>a==='All'?-1:b==='All'?1:a.localeCompare(b)),[]);
 const rows=useMemo(()=>data.filter(r=>(location==='All'||r.location===location)&&(sector==='All'||r.primary_economic_sector===sector)&&`${r.name} ${r.job_title} ${r.headline} ${r.location} ${r.primary_economic_sector} ${r.expertise_tags} ${r.areas_of_expertise}`.toLowerCase().includes(query.toLowerCase().trim())),[query,location,sector]);
 const update=(setter:(s:string)=>void)=>(v:string)=>{setter(v)};
 return <Page title="Supernova database" summary="Explore the people in your Supernova master database. Search by name, role, location, sector, or expertise, then open their LinkedIn profile." width="wide">
 <Section heading="Explore your leads" caption={rows.length?`Showing all ${rows.length.toLocaleString()} leads`:'No matching leads'}>
 <Grid columns={3}><Input label="Search database" value={query} onChange={update(setQuery)} placeholder="Name, role, location, or expertise"/><Select label="Location" options={locations} value={location} onChange={update(setLocation)}/><Select label="Sector" options={sectors} value={sector} onChange={update(setSector)}/></Grid>
 <div className="database-toolbar"><Button label="Clear filters" onClick={()=>{setQuery('');setLocation('All');setSector('All')}}/></div>
 {rows.length?<Table columns={['Name','Role / headline','Location','Sector','Expertise','LinkedIn']} rows={rows.map(r=>[<div style={{display:'flex',gap:10,alignItems:'center'}}><Avatar name={r.name||'?'} size={36} profileUrl={r.linkedin_url}/><a className="person-link" href={personHref(r.linkedin_url,r.key)}>{r.name||'Unnamed lead'}</a></div>,r.job_title||r.headline||'—',r.location||'—',[r.primary_economic_sector,r.secondary_economic_sector].filter(Boolean).join(' · ')||'—',r.areas_of_expertise||r.expertise_tags.replace(/[\[\]"]/g,'')||'—',r.linkedin_url?<a href={r.linkedin_url} target="_blank" rel="noopener noreferrer">Open profile ↗</a>:'No profile'])}/>:<Text>No leads match these filters. Try a different search or clear the filters.</Text>}
 </Section><Section heading="About this directory"><Text>Records from both exports are matched by database ID or LinkedIn profile. More recently updated nonempty fields take precedence. Locations are shown as supplied; missing details are marked with a dash.</Text></Section>
 </Page>
}

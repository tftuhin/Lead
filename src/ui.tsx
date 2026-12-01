import {useState, type ReactNode} from 'react';
import photos from './photos.json';
import {findPerson} from './data';
export {useCallback,useEffect,useMemo,useState} from 'react';
type Children={children?:ReactNode};
export function Page({title,summary,children,minimalBranding=false,hideDirectoryBadge=false}:{title:string;summary?:string;width?:string;minimalBranding?:boolean;hideDirectoryBadge?:boolean}&Children){return <main><header><div className="brand">✳ SUPERNOVA {!minimalBranding&&!hideDirectoryBadge&&<span>LEAD DIRECTORY</span>}</div><h1>{title}</h1>{summary&&<p className="summary">{summary}</p>}</header>{children}{!minimalBranding&&<footer>SUPERNOVA / RELATIONSHIPS THAT MATTER</footer>}</main>}
export function Section({heading,caption,children}:{heading?:string;caption?:string}&Children){return <section><div className="section-heading">{heading&&<h2>{heading}</h2>}{caption&&<span>{caption}</span>}</div>{children}</section>}
export function Metrics({metrics}:{metrics:{value:string;label:string;detail:string;tone?:string}[]}){return <div className={"metrics"+(metrics.length===2?" metrics-two":"")}>{metrics.map(m=><article key={m.label}><span>{m.label}</span><strong>{m.value}</strong><p>{m.detail}</p></article>)}</div>}
export function Grid({children,columns}:{columns:number;plain?:boolean}&Children){return <div className={'grid grid-'+columns}>{children}</div>}
export function Text({children}:Children){return <p className="note">{children}</p>}
export function Divider(){return <hr/>}
export function Floating({children}:Children&{edge?:string;align?:string}){return <div className="floating">{children}</div>}
export function BackToTop(){return <button onClick={()=>window.scrollTo({top:0,behavior:'smooth'})} aria-label="Back to top">↑</button>}
export function Button({label,...p}:{label:string;onClick:()=>void;disabled?:boolean}){return <button {...p}>{label}</button>}
export function Status({children,tone}:Children&{tone?:string}){return <span className={'badge '+(tone||'')}>{children}</span>}
export function Avatar({name,size,profileUrl=''}:{name:string;size:number;profileUrl?:string}){
 const key=decodeURIComponent(profileUrl).toLowerCase().match(/(?:linkedin\.com\/)?in\/([^/?#]+)/)?.[1]||'';
 const photo=(photos as Record<string,{image:string;source:string}>)[key];
 const [failedImage,setFailedImage]=useState('');
 const local=findPerson(profileUrl)?.photo;
 if(local&&failedImage!==local)return <span className="avatar avatar-photo" style={{width:size,height:size}}><img src={'./'+local} alt={name} width={size} height={size} loading="lazy" onError={()=>setFailedImage(local)} style={{width:'100%',height:'100%',objectFit:'cover',borderRadius:'50%'}}/></span>;
 if(photo&&failedImage!==photo.image)return <a className="avatar" href={photo.source} target="_blank" rel="noopener noreferrer" title={`Photo source for ${name}`} style={{width:size,height:size}}><img src={photo.image} alt={name} width={size} height={size} loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailedImage(photo.image)} style={{width:'100%',height:'100%',objectFit:'cover',borderRadius:'50%'}}/></a>;
 return <span className="avatar" style={{width:size,height:size,fontSize:size>=64?size*0.3:undefined}} aria-label={name}>{name.split(' ').filter(Boolean).slice(0,2).map(n=>n[0]).join('')}</span>
}
export function Input({label,value,onChange,placeholder}:{label:string;value:string;onChange:(v:string)=>void;placeholder:string}){return <label className="field">{label}<input value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder}/></label>}
type Option<T extends string>=T|{value:T;label:string;count?:number};
export function Select<T extends string>({label,value,onChange,options}:{label?:string;value:T;onChange:(v:T)=>void;options:readonly Option<T>[]}){return <label className="field">{label}<select aria-label={label||'Outreach status'} value={value} onChange={e=>onChange(e.target.value as T)}>{options.map(o=>{const v=typeof o==='string'?o:o.value;return <option value={v} key={v}>{typeof o==='string'?o:o.label}</option>})}</select></label>}
export function Segmented<T extends string>({value,onChange,options}:{value:T;onChange:(v:T)=>void;options:readonly {value:T;label:string;count?:number}[]}){return <div className="segments" role="group" aria-label="Supernova membership">{options.map(o=><button key={o.value} aria-pressed={o.value===value} onClick={()=>onChange(o.value)}>{o.label}<span>{o.count?.toLocaleString()}</span></button>)}</div>}
export function Toggle({label,value,onChange}:{label:string;value:boolean;onChange:(v:boolean)=>void}){return <label className="toggle"><input type="checkbox" checked={value} onChange={e=>onChange(e.target.checked)}/>{label}</label>}
type Cell=ReactNode|{text:string;tone:string};
export function Table({columns,rows}:{columns:string[];rows:Cell[][];emphasis?:number;align?:string[]}){return <div className="table-wrap" role="region" aria-label="Lead directory" tabIndex={0}><table><thead><tr>{columns.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{rows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell&&typeof cell==='object'&&'text' in cell?<Status tone={cell.tone}>{cell.text}</Status>:cell as ReactNode}</td>)}</tr>)}</tbody></table></div>}

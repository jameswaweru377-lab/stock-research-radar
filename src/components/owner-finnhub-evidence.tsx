"use client";
import {useState} from 'react';
import {finnhubDescriptions,finnhubGroups,type EvidenceField,type FinnhubEvidence,type FinnhubEvidenceStatus,type FinnhubGroup} from '../lib/studio/finnhub-evidence';

const groups:{id:FinnhubGroup;label:string;cost:number}[]=[
 {id:'company',label:'Load company metrics',cost:3},
 {id:'earnings',label:'Load earnings',cost:2},
 {id:'insiders',label:'Load insider evidence',cost:2},
 {id:'news',label:'Load news',cost:2},
 {id:'market',label:'Load quote and IPOs',cost:2},
];
const statusLabels:Record<FinnhubEvidenceStatus,string>={
 ok:'Retrieved',partial:'Partial coverage',stale:'Stale observation',empty:'No records in available coverage',
 unavailable:'Unavailable',denied:'Access denied by provider',quota:'Shared quota unavailable',disabled:'Not enabled',
};
const statusDetails:Partial<Record<FinnhubEvidenceStatus,string>>={
 empty:'The provider returned an empty result within this bounded query. This does not establish that no events occurred.',
 unavailable:'No valid provider evidence could be retrieved.',
 denied:'Current credentials do not allow this endpoint. No paid fallback or retry.',
 quota:'The free provider permit or rate limit was unavailable. No provider retry.',
 disabled:'The private Finnhub evidence integration is not enabled.',
};
const value=(f:EvidenceField)=>f.value===null?'Unavailable':(typeof f.value==='number'?f.value.toLocaleString('en-US',{maximumFractionDigits:4}):f.value)+(f.unit?' '+f.unit:'');
export function FinnhubEvidenceCard({evidence}:{evidence:FinnhubEvidence}){
 const d=finnhubDescriptions[evidence.category];
 return <section className="rounded-lg border border-[var(--border)] p-3 space-y-2" aria-label={d.label}>
  <div className="flex flex-wrap items-start justify-between gap-2">
   <h4 className="font-semibold">{d.label}</h4>
   <span className="muted text-xs">{statusLabels[evidence.status]}{evidence.retrievedAt?" at retrieval":""}</span>
  </div>
  <p className="muted text-xs"><a className="studio-link" href={evidence.sourceUrl} target="_blank" rel="noreferrer">Finnhub source</a> · Observation/period: {evidence.asOf??'Not supplied'} · Retrieved: {evidence.retrievedAt??'Not retrieved'}</p>
  <p className="muted text-xs">{d.note}</p>
  {statusDetails[evidence.status]&&<p className="muted text-sm">{statusDetails[evidence.status]}</p>}
  {!!evidence.rows.length&&<ul className="space-y-3">
   {evidence.rows.map(r=><li key={r.id}>
    {r.url?<a className="studio-link break-words" href={r.url} target="_blank" rel="noreferrer">{r.label}</a>:<p className="text-sm font-medium break-words">{r.label}</p>}
    {r.date&&<p className="muted text-xs">{r.date}</p>}
    {!!r.fields.length&&<dl className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-1">
     {r.fields.map((f,i)=><div key={f.label+':'+i} className="min-w-0"><dt className="muted text-xs break-words">{f.label}</dt><dd className="text-sm tabular-nums break-words">{value(f)}</dd></div>)}
    </dl>}
   </li>)}
  </ul>}
 </section>;
}

type Outcome={symbol:string;group:FinnhubGroup;state:'loading'|'ready'|'error';data:FinnhubEvidence[]};
export function OwnerFinnhubEvidence({symbol}:{symbol:string}){
 const [outcome,setOutcome]=useState<Outcome|null>(null);
 const active=outcome?.symbol===symbol?outcome:null;
 async function load(group:FinnhubGroup){
  if(active?.state==='loading')return;
  setOutcome({symbol,group,state:'loading',data:[]});
  try {
   const params=new URLSearchParams({symbol,group});
   const response=await fetch('/api/account/research/finnhub-evidence?'+params,{cache:'no-store',signal:AbortSignal.timeout(35000)});
   if(!response.ok)throw Error();
   const result=await response.json();
   if(result.symbol!==symbol||result.group!==group||!Array.isArray(result.evidence)||result.evidence.length!==finnhubGroups[group].length||!finnhubGroups[group].every((c,i)=>result.evidence[i]?.category===c&&result.evidence[i]?.source==='Finnhub'&&Array.isArray(result.evidence[i]?.rows)))throw Error();
   setOutcome({symbol,group,state:'ready',data:result.evidence});
  }catch{setOutcome({symbol,group,state:'error',data:[]})}
 }
 return <section className="space-y-3 pt-3 border-t border-[var(--border)]" aria-label="Additional Finnhub evidence">
  <h3 className="font-semibold">Additional Finnhub evidence</h3>
  <p className="muted text-xs">Private owner only. Free personal-use categories, loaded individually on demand. Account access may vary. SEC and Alpaca remain primary; no score, alert, AI request or primary price uses this evidence.</p>
  <div className="flex flex-wrap gap-2">
   {groups.map(g=><button key={g.id} type="button" className="control" aria-pressed={active?.group===g.id} disabled={active?.state==='loading'} onClick={()=>void load(g.id)}>{active?.group===g.id&&active.state==='loading'?'Checking…':g.label} <span className="muted text-xs">({g.cost} max calls)</span></button>)}
  </div>
  <div aria-live="polite">
   {active?.state==='loading'&&<p className="muted text-sm">Requesting bounded evidence…</p>}
   {active?.state==='error'&&<p className="muted text-sm">Owner authorization or provider evidence unavailable.</p>}
   {!active&&<p className="muted text-xs">Select a group to check available data. Nothing is fetched automatically.</p>}
  </div>
  {active?.state==='ready'&&<div className="space-y-3">{active.data.map(e=><FinnhubEvidenceCard key={e.category} evidence={e}/>)}</div>}
 </section>;
}

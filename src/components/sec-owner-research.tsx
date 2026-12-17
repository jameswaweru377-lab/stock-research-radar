"use client";
import {useState,useRef} from "react";
import type {OwnerSecResearchEvidence,SecResearchGroup} from "../lib/sec/owner-research-types";
import type {SecFinancialFact} from "../lib/sec/types";

const titles={annual:"Annual report: risks & business segments",insiders:"Reported insider transactions & holdings",manifest:"Older SEC filings",archive:"Older SEC filings",statements:"Five-year reported accounting history"} as const;
const intro={annual:"Read sourced excerpts and explicit inline XBRL segment observations from the latest verified annual report. Reported segment and geographic dimensions are separate and must not be added together.",insiders:"Read up to eight recent Forms 3, 4 or 5 from SEC ownership XML. Reporting owners are listed separately from transactions. Acquired/disposed codes are not automatically open-market purchases or sales.",manifest:"Retrieve the issuer’s older filing archive manifest, then choose one date range to view its validated filings.",archive:"Retrieve the issuer’s older filing archive manifest, then choose one date range to view its validated filings.",statements:"Look up up to five years of reported financial observations, retaining units, time periods, amendments and official filing dates. Restated history is not point-in-time backtest evidence."} as const;
const safeSec=(url:string|null|undefined)=>typeof url==="string"&&/^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/\d{1,10}\/\d{18}\/(?:[\w.-]+)?$/.test(url)&&!url.includes("..")?url:null;
function SourceLink({url,label}:{url:string|null|undefined;label:string}){const href=safeSec(url);return href?<a className="underline font-medium" href={href} target="_blank" rel="noreferrer">{label}</a>:<span>{label}</span>}
function ReportedAmount({value,unit}:{value:number;unit:string}){return <span className="tabular-nums">{value.toLocaleString("en-US",{maximumSignificantDigits:21})} {unit}</span>}
function HistoricalRows({rows}:{rows:SecFinancialFact[]}){
 const metrics=[...new Map(rows.map(r=>[r.metric,r.label])).entries()];const [metric,setMetric]=useState(metrics[0]?.[0]??"");
 const selected=metrics.some(([key])=>key===metric)?metric:metrics[0]?.[0];
 return metrics.length?<><label className="flex flex-wrap gap-2 items-center text-sm">Reported metric<select className="control" value={selected} onChange={e=>setMetric(e.target.value)}>{metrics.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
 <div className="overflow-x-auto" role="region" tabIndex={0} aria-label="Historical financial observations"><table className="data-table"><thead><tr><th scope="col">Period</th><th scope="col">Value</th><th scope="col">Filed</th><th scope="col">Tag</th></tr></thead><tbody>{rows.filter(r=>r.metric===selected).map((r,i)=><tr key={`${r.accession}-${r.end}-${r.unit}-${i}`}><td>{r.start?r.start+" to ":""}{r.end}</td><td><ReportedAmount value={r.value} unit={r.unit}/></td><td><SourceLink url={r.sourceUrl} label={r.form+" · "+r.filed}/></td><td className="text-xs">{r.tag}</td></tr>)}</tbody></table></div></>:<p className="muted">No validated reported observations found.</p>;
}
/** Only explicit clicks load SEC reports. No useEffect or scheduled fetching. */
type PanelProps={symbol:string;group:Exclude<SecResearchGroup,"archive">};
export function SecOwnerResearch(props:PanelProps){return <SecOwnerResearchPanel key={props.symbol+":"+props.group} {...props}/>;}
function SecOwnerResearchPanel({symbol,group}:PanelProps){
 const [value,setValue]=useState<OwnerSecResearchEvidence|null>(null),[archive,setArchive]=useState<OwnerSecResearchEvidence|null>(null),[part,setPart]=useState("");
 const [loading,setLoading]=useState(false),[error,setError]=useState(false);const inFlight=useRef(false);
 async function load(requestGroup:SecResearchGroup,selected?:string){
  if(inFlight.current)return;inFlight.current=true;setLoading(true);setError(false);
  if(requestGroup==="archive"){setArchive(null);}else{setValue(null);setArchive(null);setPart("");}
  try{const params=new URLSearchParams({symbol,group:requestGroup,...(selected?{part:selected}:{})});const response=await fetch("/api/account/research/sec-evidence?"+params,{cache:"no-store",credentials:"same-origin",redirect:"error",signal:AbortSignal.timeout(58_000)});if(!response.ok)throw Error();const data=await response.json() as OwnerSecResearchEvidence;
   if(data.symbol!==symbol||data.group!==requestGroup||!["ok","partial","unavailable","disabled"].includes(data.status)||typeof data.reason!=="string")throw Error();
   if(requestGroup==="archive")setArchive(data);else{setValue(data);setArchive(null);setPart("");}
  }catch{setError(true);}finally{inFlight.current=false;setLoading(false);}
 }
 const manifest=value&&"manifest" in value?value.manifest:null;const selected=part||manifest?.files[0]?.name||"";
 return <section className="panel p-5 space-y-3" aria-label={titles[group]}>
  <h2 className="text-xl font-semibold">{titles[group]}</h2><p className="muted text-sm">{intro[group]} Owner-only, on demand. No AI or additional periodic requests.</p>
  <button className="control" type="button" disabled={loading} onClick={()=>void load(group)}>{loading?"Checking…":value?"Check again":"Load SEC evidence"}</button>
  {error&&<p role="status" className="muted">SEC evidence or owner access unavailable. No automatic retry.</p>}
  {value&&<p role="status" className="muted text-sm">{value.status} · {value.reason}</p>}
  {value&&"annual" in value&&<>
   <p className="muted text-xs"><SourceLink url={value.annual.sourceUrl} label={`${value.annual.form??"Annual report"} · filed ${value.annual.filed??"Unavailable"}`}/> · Reporting period {value.annual.asOf??"Unavailable"} · Checked {value.annual.retrievedAt??"Unavailable"}</p>
   <h3 className="font-semibold">Reported business and geographic segments</h3><p className="muted text-xs">{value.annual.segments.status} · {value.annual.segments.reason}</p>
   {!!value.annual.segments.records.length&&<div className="overflow-x-auto" role="region" tabIndex={0} aria-label="Segment facts"><table className="data-table"><thead><tr><th scope="col">Dimension / member</th><th scope="col">Metric</th><th scope="col">Period</th><th scope="col">Reported value</th></tr></thead><tbody>{value.annual.segments.records.map((r,i)=><tr key={`${r.concept}-${r.member}-${r.periodEnd}-${i}`}><td className="text-xs"><strong>{r.member}</strong><p className="muted">{r.dimension}</p></td><td>{r.metric}</td><td>{r.periodStart?r.periodStart+" to ":""}{r.periodEnd}</td><td><ReportedAmount value={r.value} unit={r.unit}/></td></tr>)}</tbody></table></div>}
   <h3 className="font-semibold">Issuer narrative excerpts</h3><p className="muted text-xs">{value.annual.narratives.status} · {value.annual.narratives.reason}</p>
   {value.annual.narratives.sections.map(s=><details key={s.id} open={s.id==="risks"||undefined}><summary className="font-semibold cursor-pointer">{s.label}</summary><p className="muted text-xs mt-1">{s.heading} · Read the full original filing for context.</p><blockquote className="text-sm mt-2 leading-relaxed break-words">{s.excerpt}</blockquote></details>)}
  </>}
  {value&&"filings" in value&&value.filings.map(f=><details key={f.accession} open><summary className="font-semibold cursor-pointer"><SourceLink url={f.sourceUrl} label={`Form ${f.form} · filed ${f.filed}`}/></summary><p className="muted text-xs">{f.status} · {f.reason} · Checked {f.retrievedAt??"Unavailable"}</p>
   <h3 className="font-semibold text-sm mt-2">Reporting owners</h3><ul className="text-sm">{f.owners.map(o=><li key={o.cik}>{o.name}{o.officerTitle?` · ${o.officerTitle}`:""}{o.isDirector?" · Director":""}{o.isOfficer?" · Officer":""}{o.isTenPercentOwner?" · 10% owner":""}</li>)}</ul>
   {!!f.transactions.length&&<div className="overflow-x-auto" role="region" tabIndex={0} aria-label="Reported non-derivative transactions"><table className="data-table"><thead><tr><th scope="col">Date / security</th><th scope="col">Code</th><th scope="col">Shares</th><th scope="col">Reported price / share</th><th scope="col">Held after</th></tr></thead><tbody>{f.transactions.map(r=><tr key={r.id}><td>{r.date}<p className="muted text-xs">{r.securityTitle}</p></td><td>{r.code} · {r.acquiredDisposed??"Unknown"}</td><td>{r.shares??"Unavailable"}</td><td>{r.pricePerShare??"Unavailable"}</td><td>{r.sharesOwnedAfter??"Unavailable"} · {r.directIndirect??"Unknown"}</td></tr>)}</tbody></table></div>}
   {!!f.holdings.length&&<ul className="text-sm mt-2 space-y-1">{f.holdings.map(r=><li key={r.id}>{r.securityTitle}: {r.sharesOwnedAfter??"Unavailable"} shares held · {r.directIndirect??"Unknown"}</li>)}</ul>}
   <p className="muted text-xs mt-2">Derivative rows excluded: {f.derivativeRows}. Filing footnotes: {f.footnoteCount}. Review the official filing for price currency, ownership nature, footnotes and amendments.</p>
  </details>)}
  {manifest&&<>
   <p className="muted text-xs">SEC manifest checked {manifest.checkedAt??"Unavailable"}. {manifest.files.length} bounded archive ranges available.</p>
   {manifest.files.length?<><label className="flex flex-wrap items-center gap-2 text-sm">Archive date range<select className="control" value={selected} disabled={loading} onChange={e=>{setPart(e.target.value);setArchive(null);}}>{manifest.files.map(f=><option key={f.name} value={f.name}>{f.filingFrom} to {f.filingTo} ({f.filingCount} filings)</option>)}</select></label><button type="button" className="control" disabled={loading||!selected} onClick={()=>void load("archive",selected)}>Load selected archive</button></>:<p className="muted">No older archive part was returned. This does not establish full historical coverage.</p>}
  </>}
  {archive&&<p role="status" className="muted text-sm">{archive.status} · {archive.reason}</p>}
  {archive&&"archive" in archive&&<><p className="muted text-xs">Range {archive.archive.file?.filingFrom??"Unavailable"} to {archive.archive.file?.filingTo??"Unavailable"} · Checked {archive.archive.checkedAt??"Unavailable"} · {archive.archive.records.length}/{archive.archive.matchedCount} validated links displayed.</p><ul className="grid gap-2 sm:grid-cols-2 text-sm">{archive.archive.records.map(r=><li key={r.accession}><SourceLink url={r.url} label={`${r.form} · filed ${r.filed}`}/>{r.reportDate&&<p className="muted text-xs">Report period {r.reportDate}</p>}</li>)}</ul></>}
  {value&&"statements" in value&&<><p className="muted text-xs">{value.statements.from??"Unavailable"} to {value.statements.to??"Unavailable"} · Checked {value.statements.checkedAt??"Unavailable"} · {value.statements.records.length} reported observations.</p><HistoricalRows rows={value.statements.records}/></>}
 </section>;
}

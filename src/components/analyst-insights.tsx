import type { NewsEvidence } from "../lib/studio/types";
import { analystReports } from "../lib/studio/analyst-insights";

export function AnalystInsights({symbol,news,now,loading=false}:{symbol:string;news:NewsEvidence|null|undefined;now:number;loading?:boolean}){
 const reports=analystReports(symbol,news,new Date(now));
 return <section className="panel p-5 space-y-4" aria-label="Analyst insights">
  <h2 className="text-lg font-semibold">Analyst insights</h2>
  <dl className="studio-stat-grid">
   {["Analyst consensus","Analyst count","Average price target","Forward P/E","Historical prediction accuracy"].map(label=><div key={label}><dt>{label}</dt><dd>Unavailable</dd></div>)}
  </dl>
  <p className="muted text-sm">Verified structured analyst coverage is not connected. News reports do not establish a complete consensus or individual analyst track record.</p>
  <h3 className="font-semibold">Recent analyst rating and price-target reports</h3>
  {loading?<p role="status">Checking available news…</p>:reports.length?<ul className="space-y-3">{reports.map(report=><li key={report.id}><a className="studio-link" href={report.url!} target="_blank" rel="noreferrer">{report.headline}</a><p className="studio-meta">{report.source} · {report.publishedAt.slice(0,10)}</p></li>)}</ul>:<p className="muted">No verified issuer-linked rating or target reports in the available recent feed.</p>}
  <p className="studio-meta">Source: Alpaca News · latest bounded 72-hour reporting window. Ratings are opinions and are not included in the research score until reliable consensus and historical validation are available.</p>
 </section>;
}

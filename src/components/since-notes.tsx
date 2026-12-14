import {sinceFlags} from "../lib/market/ewom-since";
import type {SinceRow} from "../lib/market/ewom-since";

const pct=(n:number|null|undefined)=>n==null||!Number.isFinite(n)?"—":(n>0?"+":n<0?"−":"")+Math.abs(n*100).toFixed(1)+"%";

/** Notes on what happened since the monthly ranking date. Descriptive only, never a buy or sell instruction. */
export function SinceNotes({row,compact=false}:{row:SinceRow|null|undefined;compact?:boolean}){
 const flags=sinceFlags(row);
 return <span className="since-notes">
  {(!compact||row?.change!=null)&&<span className="tabular-nums" data-tone={row?.change==null||row.change===0?undefined:row.change>0?"positive":"negative"} title={row?.baseDay?"Change from the "+row.baseDay+" close to the "+row.lastDay+" close":"Not measured yet"}>{pct(row?.change)}</span>}
  {flags.map(f=>f.url
   ?<a key={f.kind} className="since-flag" data-kind={f.kind} href={f.url} target="_blank" rel="noopener noreferrer" title={f.detail+" Opens the SEC filing."}>{f.label}</a>
   :<span key={f.kind} className="since-flag" data-kind={f.kind} title={f.detail}>{f.label}</span>)}
 </span>;
}

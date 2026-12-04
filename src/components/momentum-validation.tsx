import report from "../lib/market/classical-validation.json";
import agreementReport from "../lib/market/pattern-agreement-report.json";
import {PATTERN_NAMES,type PatternId} from "../lib/market/classical-patterns";
import type {StoredOutcome} from "../lib/market/momentum-outcomes.server";

const percent=(n:number|null)=>n===null?"N/A":(n*100).toFixed(1)+"%";
const agreementLabels:Record<string,string>={"any-pattern":"Any directional pattern","no-conflict":"No conflicting pattern","cross-family":"Cross-family","cross-timeframe":"Cross-timeframe","corroborated-pattern":"Cross-family or timeframe","pattern-and-strategy":"Pattern + existing strategy"};
const stages=["unusual-activity","early-momentum","confirmed-breakout","overextended","momentum-reversal"] as const;
const labels=["Unusual activity","Early momentum","Confirmed breakout","Overextended","Momentum reversal"];
type Event={id:string;stage:string};
export function stageMarkCounts(events:Event[],outcomes:StoredOutcome[],minutes:5|15){
 const byId=new Map(outcomes.map(o=>[o.id,o]));
 return stages.map((stage,i)=>{
  const rows=events.filter(e=>e.stage===stage);
  let higher=0,lower=0,flat=0,missing=0;
  for(const e of rows){
   const outcome=byId.get(e.id),mark=minutes===5?outcome?.mark5:outcome?.mark15;
   if(typeof mark!=="number"||!Number.isFinite(mark))missing++;else if(mark>0)higher++;else if(mark<0)lower++;else flat++;
  }
  return {stage,label:labels[i],total:rows.length,higher,lower,flat,missing};
 });
}
function Match({value}:{value:{measured:number;matched:number;directionalRate:number|null;missing:number;neutral:number;total:number}}){
 return <span title={value.matched+" matches; "+value.missing+" missing; "+value.neutral+" neutral; "+value.total+" observations"}>{value.measured?percent(value.directionalRate)+" ("+value.matched+"/"+value.measured+")":value.neutral?value.neutral+" neutral":"N/A"}</span>;
}
export function MomentumValidation({events,outcomes,ready}:{events:Event[];outcomes:StoredOutcome[];ready:boolean}){
 return <section className="panel p-4 space-y-4">
  <div><h2 className="font-semibold">Research accuracy and data coverage</h2>
   <p className="muted text-xs mt-1">Research target: 90% independently validated accuracy. Current direction-match rates do not measure classification accuracy or execution profitability. No target is claimed met.</p>
  </div>
  <div className="grid gap-2 sm:grid-cols-2">
   {[["IEX observed minute candles",report.iex],["Delayed SIP observed minute candles",report.sip]].map(([name,count])=><div className="rounded-lg border border-[var(--line)] p-3" key={name}><p className="muted text-xs">{name}</p><p className="font-semibold tabular-nums">{percent(Number(count)/report.expected)}</p><p className="muted text-[11px]">{Number(count).toLocaleString()} / {report.expected.toLocaleString()} possible intervals (no trade may mean no bar)</p></div>)}
  </div>
  <p className="muted text-xs">Replay: {report.symbols.length} fixed stocks, {report.dates[0]} to {report.dates.at(-1)}, {report.dates.length} sessions. IEX closed-bar detections marked from the next SIP bar open to a later close. First occurrence per symbol, day, pattern and timeframe. Missing and neutral observations are excluded from directional rates; flat marks count as non-matches. No commissions or slippage modeled.</p>
  <div className="grid grid-cols-3 gap-2">{report.overall.map(r=><div key={r.minutes} className="rounded-lg border border-[var(--line)] p-2"><p className="muted text-xs">{r.minutes}m mark</p><p className="font-semibold tabular-nums"><Match value={r}/></p><p className="muted text-[10px]">{r.missing} missing · {r.neutral} neutral</p></div>)}</div>
  <details className="border-t border-[var(--line)] pt-3" open>
   <summary className="cursor-pointer text-sm font-semibold">Pattern agreement validation · 23 classical patterns</summary>
   <p className="muted text-xs mt-2">{agreementReport.cohorts.all.windows} stock-session windows, {(agreementReport.cohorts.all.iex+agreementReport.cohorts.all.sip).toLocaleString()} observed minute bars across both feeds. Holdout: {agreementReport.holdoutFrom} to {agreementReport.dates.at(-1)}, {agreementReport.cohorts.holdout.windows} windows. The first four sessions form the development cohort. First candidate per stock, session and direction; no retuning on holdout.</p>
   <div className="mt-2 overflow-x-auto"><table className="w-full text-left text-xs tabular-nums"><thead><tr className="muted"><th className="py-2 pr-3">Candidate rule</th><th className="pr-3">5m</th><th className="pr-3">15m</th><th className="pr-3">60m</th><th>15m after 20 bps</th></tr></thead><tbody>{agreementReport.cohorts.holdout.agreement.map(p=><tr key={p.rule} className="border-t border-[var(--line)]"><th className="py-2 pr-3 font-medium">{agreementLabels[p.rule]}</th>{p.results.map(r=><td key={r.minutes} className="pr-3 whitespace-nowrap"><Match value={r}/></td>)}<td className="whitespace-nowrap">{percent(p.results[1].afterCostRate)} ({p.results[1].afterCostMatched}/{p.results[1].measured})</td></tr>)}</tbody></table></div>
   <p className="mt-2 text-xs font-medium">No combination promoted. Directional agreement did not consistently outperform the any-pattern baseline. Paper action thresholds are unchanged.</p>
   <p className="muted text-[11px] mt-1">The 20 bps round-trip cost is illustrative, not a live spread estimate. Overlapping observations are not independent. Missing marks are not losses or wins. These results do not establish profitability.</p>
   <details className="mt-3"><summary className="cursor-pointer text-xs font-medium">Bullish and bearish holdout breakdown</summary><div className="overflow-x-auto mt-2"><table className="w-full text-left text-xs tabular-nums"><thead><tr className="muted"><th className="py-2 pr-3">Candidate / direction</th><th>5m</th><th>15m</th><th>60m</th></tr></thead><tbody>{agreementReport.cohorts.holdout.agreement.flatMap(p=>p.directions.map(d=><tr key={p.rule+":"+d.direction} className="border-t border-[var(--line)]"><th className="py-2 pr-3 font-medium">{agreementLabels[p.rule]} · {d.direction}</th>{d.results.map(r=><td key={r.minutes} className="pr-3 whitespace-nowrap"><Match value={r}/></td>)}</tr>))}</tbody></table></div></details>
  </details>
  <details className="border-t border-[var(--line)] pt-3">
   <summary className="cursor-pointer text-sm font-medium">23 classical patterns · 1m and 5m holdout results</summary>
   <div className="mt-2 overflow-x-auto"><table className="w-full text-left text-xs tabular-nums"><thead><tr className="muted"><th className="py-2 pr-3">Pattern / frame</th><th className="pr-3">5m</th><th className="pr-3">15m</th><th>60m</th></tr></thead><tbody>{agreementReport.patterns.flatMap(p=>p.frames.map(f=><tr key={p.id+":"+f.minutes} className="border-t border-[var(--line)]"><th className="py-2 pr-3 font-medium">{PATTERN_NAMES[p.id as PatternId]} · {f.minutes}m</th>{f.results.map(r=><td key={r.minutes} className="pr-3 whitespace-nowrap"><Match value={r}/></td>)}</tr>))}</tbody></table></div>
   <p className="muted mt-2 text-[11px]">Doji is neutral. Low counts or N/A do not establish reliability. Descending triangle had detections in development but none in the holdout.</p>
  </details>
  <details className="border-t border-[var(--line)] pt-3">
   <summary className="cursor-pointer text-sm font-medium">Previous V1 replay · 13 classical patterns · 1m and 5m</summary>
   <div className="mt-2 overflow-x-auto"><table className="w-full text-left text-xs tabular-nums"><thead><tr className="muted"><th className="py-2 pr-3">Pattern / frame</th><th className="pr-3">5m</th><th className="pr-3">15m</th><th>60m</th></tr></thead><tbody>{report.patterns.flatMap(p=>p.frames.map(f=><tr key={p.id+":"+f.minutes} className="border-t border-[var(--line)]"><th className="py-2 pr-3 font-medium">{PATTERN_NAMES[p.id as PatternId]} · {f.minutes}m</th>{f.results.map(r=><td key={r.minutes} className="pr-3 whitespace-nowrap"><Match value={r}/></td>)}</tr>))}</tbody></table></div>
   <p className="muted mt-2 text-[11px]">Doji is neutral. Some patterns have very few or zero observations; these are not reliable probability estimates.</p>
  </details>
  <details className="border-t border-[var(--line)] pt-3">
   <summary className="cursor-pointer text-sm font-medium">Existing five paper setups · closed-bar diagnostic</summary>
   <p className="muted text-[11px] mt-2">This is not a replay of the two-second action engine: live spreads, quote freshness, positions and hysteresis are not modeled.</p>
   <div className="mt-2 overflow-x-auto"><table className="w-full text-left text-xs tabular-nums"><thead><tr className="muted"><th className="py-2 pr-3">Setup</th><th className="pr-3">5m</th><th className="pr-3">15m</th><th>60m</th></tr></thead><tbody>{report.strategies.map(p=><tr key={p.id} className="border-t border-[var(--line)]"><th className="py-2 pr-3 font-medium">{p.id.replaceAll("-"," ")}</th>{p.results.map(r=><td key={r.minutes} className="pr-3 whitespace-nowrap"><Match value={r}/></td>)}</tr>)}</tbody></table></div>
  </details>
  <details className="border-t border-[var(--line)] pt-3" open>
   <summary className="cursor-pointer text-sm font-medium">Recent stored stage outcomes</summary>
   <p className="muted text-[11px] mt-2">Higher/lower/flat after recording. Unusual activity and overextended are conditions, not directional forecasts. Pending or unavailable outcomes count as missing.</p>
   {!ready?<p className="muted text-xs mt-2">Outcome storage unavailable.</p>:<div className="overflow-x-auto mt-2"><table className="w-full text-left text-xs tabular-nums"><thead><tr className="muted"><th className="py-2 pr-3">Stage</th><th className="pr-3">5m up/down/flat</th><th className="pr-3">15m up/down/flat</th><th>Missing 5m/15m</th></tr></thead><tbody>{stageMarkCounts(events,outcomes,5).map((r,i)=>{const s=stageMarkCounts(events,outcomes,15)[i];return <tr key={r.stage} className="border-t border-[var(--line)]"><th className="py-2 pr-3 font-medium">{r.label} ({r.total})</th><td>{r.higher}/{r.lower}/{r.flat}</td><td>{s.higher}/{s.lower}/{s.flat}</td><td>{r.missing}/{s.missing}</td></tr>})}</tbody></table></div>}
  </details>
 </section>;
}

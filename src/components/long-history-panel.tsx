"use client";
import {useState} from "react";
import {GATE_MIN_TRADES,type VideoRow,type VideoWindow} from "../lib/market/ai-strategies";
type Report={split:string;costBps:number;source:string;train:VideoWindow;test:VideoWindow};
const KEYS=[["hold","Hold the stock"],["grok","Grok trend"],["gemini","Gemini buy-the-dip"]] as const;
const usd=(n:number)=>"$"+Math.round(n).toLocaleString("en-US");
const usdK=(n:number)=>"$"+Math.round(n/1000)+"k";
const avg=(rows:VideoRow[],k:"hold"|"grok"|"gemini")=>rows.reduce((t,r)=>t+(r[k].calmar??0),0)/rows.length;
function Summary({title,w}:{title:string;w:VideoWindow}){
 return <div className="space-y-2"><h3 className="font-semibold">{title} <span className="muted text-sm">({w.from} to {w.to})</span></h3>
  <div className="overflow-x-auto"><table className="data-table"><thead><tr><th>Strategy</th><th>{usd(10_000*w.rows.length)} became</th><th>Average Calmar</th><th>Beat holding on</th></tr></thead><tbody>
   {KEYS.map(([k,label])=><tr key={k}><th>{label}</th><td>{usd(w.rows.reduce((t,r)=>t+r[k].end,0))}</td><td>{avg(w.rows,k).toFixed(2)}</td><td>{k==="hold"?"n/a":w.rows.filter(r=>(r[k].calmar??-Infinity)>(r.hold.calmar??Infinity)).length+" of "+w.rows.length}</td></tr>)}
  </tbody></table></div></div>;
}
function ByStock({title,rows}:{title:string;rows:VideoRow[]}){
 return <div className="overflow-x-auto"><table className="data-table"><thead><tr><th>{title}</th>{KEYS.map(([,label])=><th key={label}>{label}</th>)}</tr></thead><tbody>
  {rows.map(r=><tr key={r.symbol}><th>{r.symbol}</th>{KEYS.map(([k])=><td key={k}>{usd(r[k].end)} <span className="muted text-xs">({usdK(r[k].range.low)} to {usdK(r[k].range.high)}){k!=="hold"&&(r.pass[k]?" ✓ passed":" ✗ failed")}</span></td>)}</tr>)}
 </tbody></table></div>;
}
function Gate({train,test}:{train:VideoWindow;test:VideoWindow}){
 const tried=test.rows.length*2,rules=["grok","gemini"] as const;
 const pass=(w:VideoWindow)=>w.rows.reduce((n,r)=>n+rules.filter(k=>r.pass[k]).length,0);
 const both=test.rows.reduce((n,r,i)=>n+rules.filter(k=>r.pass[k]&&train.rows[i].pass[k]).length,0);
 const beats=(w:VideoWindow)=>w.rows.filter(r=>(r.gemini.calmar??-Infinity)>(r.hold.calmar??Infinity)).length;
 const rejected=beats(train)+beats(test)===0;
 return <div className="space-y-1 text-sm">
  <p><b>Pass gate:</b> a rule passes on a stock only with at least {GATE_MIN_TRADES} trades, a better Calmar than just holding, and a worst fall no bigger than holding&apos;s. {tried} combinations tried (2 rules × {test.rows.length} stocks). Passed on the unseen years: <b>{pass(test)} of {tried}</b>. Passed on both the earlier and unseen years: <b>{both} of {tried}</b>.</p>
  {rejected&&<p><b>Gemini buy-the-dip: tested and rejected.</b> It did not beat holding on any of the {test.rows.length} stocks, in either period.</p>}
  <p>{both===0?"No rule is reliable enough to trust here, so holding the stock stays the winner.":"Only the rules that passed in both periods are worth a closer look; the rest were lucky in one period."}</p>
 </div>;
}
type Page={page:number;pages:number;total:number;source?:string;train:VideoWindow;test:VideoWindow};
const merge=(a:VideoWindow|undefined,b:VideoWindow):VideoWindow=>a?{...a,rows:[...a.rows,...b.rows]}:b;
/** Runs the same test on the stored 962 stocks, 25 per request, and keeps a running total. */
function MoreStocks(){
 const [done,setDone]=useState<{next:number;pages:number;total:number;source?:string;train?:VideoWindow;test?:VideoWindow}>({next:0,pages:0,total:0});
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");
 async function more(){
  setBusy(true);setMessage("");
  try{
   const response=await fetch("/api/market/long-history-test?page="+done.next,{credentials:"same-origin"});
   const data:Page&{status:string;reason?:string}=await response.json();
   if(!response.ok||data.status!=="ok")throw new Error(typeof data.reason==="string"?data.reason:"The next 25 stocks could not be tested.");
   setDone(d=>({next:data.page+1,pages:data.pages,total:data.total,source:typeof data.source==="string"?data.source:d.source,train:merge(d.train,data.train),test:merge(d.test,data.test)}));
  }catch(e){setMessage(e instanceof Error?e.message:"Unavailable.");}
  setBusy(false);
 }
 const {train,test}=done,finished=done.pages>0&&done.next>=done.pages;
 const ratio=(r:VideoRow)=>r.grok.end/r.hold.end,sorted=test?[...test.rows].sort((a,b)=>ratio(b)-ratio(a)):[];
 return <div className="space-y-3 border-t pt-4">
  <h3 className="font-semibold">More stocks, 25 at a time</h3>
  <p className="muted text-sm">The site also stores {done.total||962} of the most-traded US stocks and funds (alphabetical). Each press tests the next 25 and adds them to the totals below. The test above stays on its 25.</p>
  <button className="control" type="button" disabled={busy||finished} onClick={()=>void more()}>{busy?"Running…":finished?"All stocks tested":done.next?"Test the next 25 ("+done.next*25+" of "+done.total+" done)":"Test the first 25"}</button>
  {message&&<p role="status">{message}</p>}
  {train&&test&&<>
   <p className="text-sm"><b>{test.rows.length} stocks tested so far.</b></p>
   <Summary title="Earlier years" w={train}/>
   <Summary title="Unseen years" w={test}/>
   <Gate train={train} test={test}/>
   <ByStock title="Best 5 for Grok vs holding, unseen years" rows={sorted.slice(0,5)}/>
   <ByStock title="Worst 5 for Grok vs holding, unseen years" rows={sorted.slice(-5)}/>
   <p className="muted text-xs">Only stocks and funds that still trade today, so results look better than a random stock would (survivorship bias). Leveraged and inverse funds are left out. A good run on a few stocks is not proof; judge the whole count.{done.source?" "+done.source+".":""}</p>
  </>}
 </div>;
}
export function LongHistoryPanel(){
 const [state,setState]=useState<"idle"|"loading"|"ok"|"error">("idle");
 const [report,setReport]=useState<Report|null>(null);
 const [message,setMessage]=useState("");
 async function run(){
  setState("loading");setReport(null);
  try{
   const response=await fetch("/api/market/long-history-test",{credentials:"same-origin"});
   const data=await response.json();
   if(!response.ok||data.status!=="ok")throw new Error(typeof data.reason==="string"?data.reason:"The long-history test could not run.");
   setReport(data);setState("ok");
  }catch(e){setMessage(e instanceof Error?e.message:"Unavailable.");setState("error");}
 }
 return <section className="panel space-y-4 p-5" aria-labelledby="long-history-title">
  <div className="flex flex-wrap items-start justify-between gap-3">
   <div><p className="eyebrow">The contest&apos;s method, on stocks</p><h2 id="long-history-title" className="text-xl font-semibold">15 years of history: judged once on years the rules never saw</h2></div>
   <button className="control" type="button" disabled={state==="loading"} onClick={()=>void run()}>{state==="loading"?"Running…":"Run the test"}</button>
  </div>
  <p className="muted text-sm">The 25 stored stocks and funds, each starting with $10,000 (META starts in May 2012, when it listed). The rules are fixed first and scored on the earlier years, then on the later years, the way the video did it. This is a look at the past, not a forecast.</p>
  {state==="error"&&<p role="status">{message}</p>}
  {report&&<>
   <Summary title="Earlier years" w={report.train}/>
   <Summary title="Unseen years" w={report.test}/>
   <Gate train={report.train} test={report.test}/>
   <ByStock title="Unseen years, by stock" rows={report.test.rows}/>
   <p className="muted text-xs">Calmar is annual growth divided by the largest fall from a peak. Costs {report.costBps / 100}% each way; no taxes, slippage or leverage. Rules are the originals, not tuned. The range in brackets covers 90% of 1,000 reshuffles of the rule&apos;s own daily returns; it shows how much luck was involved, not a forecast, and ignores that real markets trend. {report.source}. Only large, well-known stocks and funds that still exist today, so results look better than a random stock would.</p>
  </>}
  <MoreStocks/>
 </section>;
}

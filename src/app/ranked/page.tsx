import type {Metadata} from "next";
import Link from "next/link";
import {CompanyLogo} from "@/components/company-logo";
import {WatchlistButton} from "@/components/watchlist-button";
import {readQualityList} from "@/lib/market/listing-snapshot.server";
import {parseRankedQuery,profitRank,rankedPage,type RankedQuery,type RankedSort} from "@/lib/market/ranked-list";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Ranked"};

const day=(iso:string)=>new Date(iso+"T12:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
const usd=(n:number|null)=>n==null?"—":"$"+n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const pct=(n:number|null)=>n==null||!Number.isFinite(n)?"—":(n>0?"+":n<0?"−":"")+Math.abs(n).toFixed(2)+"%";
const tone=(n:number|null)=>n==null||n===0?undefined:n>0?"positive":"negative";

function href(q:RankedQuery,changes:Partial<RankedQuery>){
 const next={...q,...changes},p=new URLSearchParams();
 if(next.q)p.set("q",next.q);if(next.industry)p.set("industry",next.industry);if(next.min)p.set("min",String(next.min));
 if(next.sort!=="score")p.set("sort",next.sort);if(next.dir!=="desc")p.set("dir",next.dir);if(next.page>1)p.set("page",String(next.page));
 const s=p.toString();return "/ranked"+(s?"?"+s:"");
}
/** 0–1 rank within the industry as a small bar; "—" when the company did not report it. */
function Bar({v,label}:{v:number|null|undefined;label:string}){
 if(v==null)return <span className="muted" title={label+": not available"}>—</span>;
 return <span className="ranked-bar" title={label+": "+Math.round(v*100)+" of 100 vs industry peers"}><i style={{width:Math.round(v*100)+"%"}}/></span>;
}

export default async function RankedPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const q=parseRankedQuery(await searchParams);
 const data=await readQualityList();
 const view=data?rankedPage(data.rows,q):null;
 const head=(sort:RankedSort,label:string,title?:string)=>{const active=q.sort===sort;
  return <th scope="col" title={title} aria-sort={active?(q.dir==="asc"?"ascending":"descending"):"none"}><Link prefetch={false} href={href(q,{sort,dir:active&&q.dir==="desc"?"asc":"desc",page:1})}>{label}{active?(q.dir==="asc"?" ↑":" ↓"):""}</Link></th>;};
 const fwd=data?.forward?.score;
 return <div className="radar-redesign-page space-y-3">
  <h1 className="sr-only">Ranked</h1>
  {data?<p className="muted text-xs">{data.stocks.toLocaleString("en-US")} US stocks ranked on business quality · as of {day(data.asof)} · updated monthly · <span className="studio-chip" data-tone="positive">Evidence: {data.tier}</span>{fwd&&fwd.n>0?<> · checked on later months: right direction in {fwd.right_direction??0} of {fwd.n}</>:null}</p>
   :<p className="muted text-xs">The ranked list is being prepared. It is published once a month.</p>}
  <form className="terminal-movers-controls ranked-filters" action="/ranked" method="get">
   <label className="terminal-movers-search"><span className="sr-only">Search</span><input type="search" name="q" className="control terminal-theme-control" placeholder="Search ticker or company" defaultValue={q.q}/></label>
   <label><span className="sr-only">Industry</span><select name="industry" className="control" defaultValue={q.industry}><option value="">All industries</option>{view?.industries.map(i=><option key={i}>{i}</option>)}</select></label>
   <label><span className="sr-only">Minimum rank</span><select name="min" className="control" defaultValue={String(q.min)}><option value="0">Any rank</option><option value="50">Top half (50+)</option><option value="70">70 and above</option><option value="80">80 and above</option><option value="90">Top 10% (90+)</option></select></label>
   {q.sort!=="score"&&<input type="hidden" name="sort" value={q.sort}/>}{q.dir!=="desc"&&<input type="hidden" name="dir" value={q.dir}/>}
   <button className="action" type="submit">Show</button>
   {(q.q||q.industry||q.min)?<Link className="control" prefetch={false} href="/ranked">Clear</Link>:null}
  </form>
  <section className="panel overflow-hidden" aria-label="Ranked stocks">
   {view&&view.rows.length?<div className="studio-scroll" tabIndex={0} role="region" aria-label="Ranked stocks table"><table className="data-table steady-table ranked-table text-xs">
    <thead><tr><th scope="col" title="Position among all ranked stocks">#</th>{head("symbol","Company")}<th scope="col">Industry</th>{head("price","Last close")}{head("change","Last day")}
     {head("profit","Profit","Gross and operating profit vs assets, ranked within the industry")}<th scope="col" title="Profit backed by cash (low accruals), within the industry">Cash-backed</th>
     {head("shares","Few new shares","Little or no new shares issued in the last year, within the industry")}{head("trend","Industry trend","The industry's 12-month return, against all industries")}
     {head("score","Quality rank","0–100: better than this share of all ranked US stocks")}<th scope="col"><span className="sr-only">Watchlist</span></th></tr></thead>
    <tbody>{view.rows.map(r=><tr key={r.symbol}>
     <td className="muted tabular-nums">{r.position}</td>
     <th scope="row"><Link href={"/stocks/"+encodeURIComponent(r.symbol)+"#quality-rank"} prefetch={false} className="flex items-center gap-2 no-underline hover:underline"><CompanyLogo symbol={r.symbol} size={21}/><span className="min-w-0"><span className="block font-semibold text-[var(--ink)]">{r.symbol}</span><span className="block max-w-[16rem] truncate text-[10px] font-normal muted">{r.name}</span></span></Link></th>
     <td className="ranked-industry">{r.industry}</td>
     <td className="tabular-nums">{usd(r.price)}</td>
     <td className="tabular-nums" data-tone={tone(r.change)}>{pct(r.change)}</td>
     <td><Bar v={profitRank(r)} label="Profit"/></td>
     <td><Bar v={r.signals.accruals} label="Cash-backed profit"/></td>
     <td><Bar v={r.signals.share_growth} label="Few new shares"/></td>
     <td><Bar v={r.signals.industry_momentum} label="Industry trend"/></td>
     <td><span className="steady-score" data-tone={r.score>=80?"positive":undefined}><span className="steady-bar"><i style={{width:r.score+"%"}}/></span><b>{r.score}</b></span></td>
     <td><WatchlistButton symbol={r.symbol} compact/></td>
    </tr>)}</tbody></table></div>
   :<p className="muted p-4 text-sm">{data?"No ranked stock matches these filters.":"Ranked list unavailable right now."}</p>}
   {view&&view.pages>1&&<footer className="ranked-footer"><span className="muted text-xs">{view.matches.toLocaleString("en-US")} stocks · page {view.page} of {view.pages}</span><nav className="flex gap-2">{view.page>1&&<Link className="control" prefetch={false} href={href(q,{page:view.page-1})}>Previous</Link>}{view.page<view.pages&&<Link className="control" prefetch={false} href={href(q,{page:view.page+1})}>Next</Link>}</nav></footer>}
  </section>
  <details className="muted text-xs"><summary>How this works</summary><p>Each month every US stock priced at $5 or more and trading at least $5M a day is scored from its SEC filings, using only what was public at the time: profit vs assets, profit backed by cash, slow asset growth, few new shares, low interest costs, and its industry&apos;s 12-month trend. Each part is ranked against the company&apos;s own industry, then averaged. The quality rank says what share of all ranked stocks it beats. In a pre-registered test on 2022–2025 (years not used to build it), higher-ranked stocks did better the next month on average: a small edge, not a promise. It ranks companies; it is not a buy or sell signal. Last close and last day come from the latest completed session{data?.session?" ("+day(data.session)+")":""}.</p></details>
 </div>;
}

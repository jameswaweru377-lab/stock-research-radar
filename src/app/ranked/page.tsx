import type {Metadata} from "next";
import {companyName} from "../../lib/market/company-name";
import Link from "next/link";
import {CompanyLogo} from "@/components/company-logo";
import {CurrencyAmount} from "@/components/currency";
import {WatchlistButton} from "@/components/watchlist-button";
import {SinceNotes} from "@/components/since-notes";
import {PagePurpose,purposes} from "@/components/page-purpose";
import {readMomentumLeaders,readQualityList,readRankedTrack} from "@/lib/market/listing-snapshot.server";
import {MomentumLeaders} from "@/components/momentum-leaders";
import {RankedTrackCard} from "@/components/ranked-track-card";
import {parseRankedQuery,rankedPage,type RankedQuery,type RankedSort} from "@/lib/market/ranked-list";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Ranked"};

const day=(iso:string)=>new Date(iso+"T12:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
const pct=(n:number|null)=>n==null||!Number.isFinite(n)?"—":(n>0?"+":n<0?"−":"")+Math.abs(n).toFixed(2)+"%";
const tone=(n:number|null|undefined)=>n==null||n===0?undefined:n>0?"positive":"negative";
const ratio=(n:number|null|undefined)=>n==null?"—":(n>0?"+":n<0?"−":"")+Math.abs(n*100).toFixed(0)+"%";

function href(q:RankedQuery,changes:Partial<RankedQuery>){
 const next={...q,...changes},p=new URLSearchParams();
 if(next.q)p.set("q",next.q);if(next.industry)p.set("industry",next.industry);if(next.min)p.set("min",String(next.min));
 if(next.flagged)p.set("flagged","1");if(next.sort!=="score")p.set("sort",next.sort);if(next.dir!=="desc")p.set("dir",next.dir);if(next.page>1)p.set("page",String(next.page));
 const s=p.toString();return "/ranked"+(s?"?"+s:"");
}
/** 0–1 rank within the industry as a small bar; "—" when the company did not report it. */
function Bar({v,label}:{v:number|null|undefined;label:string}){
 if(v==null)return <span className="muted" title={label+": not available"}>—</span>;
 return <span className="ranked-bar" title={label+": "+Math.round(v*100)+" of 100 vs industry peers"}><i style={{width:Math.round(v*100)+"%"}}/></span>;
}

export default async function RankedPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const raw=await searchParams;
 const rising=(Array.isArray(raw.view)?raw.view[0]:raw.view)==="rising";
 const q=parseRankedQuery(raw);
 const [data,track,leaders]=await Promise.all([rising?null:readQualityList(),rising?null:readRankedTrack(),readMomentumLeaders()]);
 const steady=new Set(leaders?.rows.map(r=>r.symbol)??[]);
 const tabs=<nav className="flex gap-2" aria-label="Ranked views"><Link prefetch={false} className="control" href="/ranked" aria-current={rising?undefined:"page"}>Quality rank</Link><Link prefetch={false} className="control" href="/ranked?view=rising" aria-current={rising?"page":undefined}>Rising steadily</Link></nav>;
 if(rising)return <div className="radar-redesign-page space-y-3">
  {tabs}
  <PagePurpose purpose={purposes.momentum}/>
  <MomentumLeaders file={leaders}/>
 </div>;
 const view=data?rankedPage(data.rows,q):null;
 const head=(sort:RankedSort,label:string,title?:string)=>{const active=q.sort===sort;
  return <th scope="col" title={title} aria-sort={active?(q.dir==="asc"?"ascending":"descending"):"none"}><Link prefetch={false} href={href(q,{sort,dir:active&&q.dir==="desc"?"asc":"desc",page:1})}>{label}{active?(q.dir==="asc"?" ↑":" ↓"):""}</Link></th>;};
 const fwd=data?.forward?.top20;
 return <div className="radar-redesign-page space-y-3">
  {tabs}
  <PagePurpose purpose={purposes.ranked}/>
  {data&&view&&<div className="radar-reference-kpis" aria-label="Ranking summary"><div><span>Total ranked</span><strong>{data.stocks.toLocaleString("en-US")}</strong><small>Monthly quality ranking</small></div><div><span>Matching stocks</span><strong>{view.matches.toLocaleString("en-US")}</strong><small>Current filters</small></div><div><span>Stocks with notes</span><strong>{view.flagged.toLocaleString("en-US")}</strong><small>Since ranking date</small></div><div><span>Ranking date</span><strong className="radar-kpi-date">{day(data.asof)}</strong><small>{data.tier}</small></div></div>}
  <RankedTrackCard view={track}/>
  {data&&<p className="text-xs" title="Tested after trading costs on 2022-2026. Fewer swaps kept more of the gain.">Tip: if you follow the top 20, replace a stock only when it falls out of the top 40. In our cost test this kept more of the gain than swapping every month.</p>}
  {data?<p className="muted text-xs">{data.stocks.toLocaleString("en-US")} profitable US companies ranked{data.eligible?" (of "+data.eligible.toLocaleString("en-US")+" liquid stocks; loss-makers are not ranked)":""} · as of {day(data.asof)} · updated monthly · <span className="studio-chip" data-tone="positive">Evidence: {data.tier}</span>{fwd&&fwd.n>0?<> · later months: top 20 beat the average stock in {fwd.right_direction??0} of {fwd.n}</>:null}</p>
   :<p className="muted text-xs">The ranked list is being prepared. It is published once a month.</p>}
  {data&&view&&<p className="text-xs ranked-since-note" title="Pre-registered test: selling a ranked stock right after a bad results day, 2022–2026, after costs, did worse than waiting for the monthly update (docs/EARNINGS_DROP_EXIT_PREREGISTRATION.md).">
   The rank changes once a month (that is how it was tested). <b>Since rank</b> shows what happened after {day(data.asof)}: results filed with the SEC and falls of 10% or more. These are notes, not sell signals: in our test, selling right after a bad results day did worse than waiting for the monthly update.
   {view.flagged>0&&!q.flagged?<> <Link prefetch={false} href={href(q,{flagged:true,page:1})}>{view.flagged.toLocaleString("en-US")} {view.flagged===1?"stock has":"stocks have"} notes</Link></>:null}</p>}
  <form className="terminal-movers-controls ranked-filters" action="/ranked" method="get">
   <label className="terminal-movers-search"><span className="sr-only">Search</span><input type="search" name="q" className="control terminal-theme-control" placeholder="Search ticker or company" defaultValue={q.q}/></label>
   <label><span className="sr-only">Industry</span><select name="industry" className="control" defaultValue={q.industry}><option value="">All industries</option>{view?.industries.map(i=><option key={i}>{i}</option>)}</select></label>
   <label><span className="sr-only">Minimum rank</span><select name="min" className="control" defaultValue={String(q.min)}><option value="0">Any rank</option><option value="50">Top half (50+)</option><option value="70">70 and above</option><option value="80">80 and above</option><option value="90">Top 10% (90+)</option></select></label>
   {q.sort!=="score"&&<input type="hidden" name="sort" value={q.sort}/>}{q.dir!=="desc"&&<input type="hidden" name="dir" value={q.dir}/>}
   <button className="action" type="submit">Show</button>
   <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="flagged" value="1" defaultChecked={q.flagged}/>Only stocks with notes</label>
   {(q.q||q.industry||q.min||q.flagged)?<Link className="control" prefetch={false} href="/ranked">Clear</Link>:null}
  </form>
  <section className="panel overflow-hidden" aria-label="Ranked stocks">
   {view&&view.rows.length?<div className="studio-scroll" tabIndex={0} role="region" aria-label="Ranked stocks table"><table className="data-table steady-table ranked-table text-xs">
    <thead><tr><th scope="col" title="Position among all ranked stocks">#</th>{head("symbol","Company")}<th scope="col">Industry</th>{head("price","Last close")}{head("change","Last day")}{head("since","Since rank","Price change since the ranking date's close, plus notes: results filed with the SEC since then, and falls of 10% or more. Notes, not sell signals.")}
     {head("profit","Profit","Operating profit vs assets, ranked within the industry")}{head("growth","Revenue growth","Last 12 months vs the 12 months before")}
     {head("pe","P/E","Price ÷ earnings over the last 12 months. Lower is cheaper; ranked within the industry")}{head("trend","12-month trend","Share price change over 12 months, skipping the latest month")}
     {head("shares","Few new shares","Little or no new shares issued in the last year, within the industry")}
     {head("score","Quality rank","0–100: better than this share of all ranked US stocks")}<th scope="col"><span className="sr-only">Watchlist</span></th></tr></thead>
    <tbody>{view.rows.map(r=><tr key={r.symbol}>
     <td className="muted tabular-nums">{r.position}</td>
     <th scope="row"><Link href={"/stocks/"+encodeURIComponent(r.symbol)+"#quality-rank"} prefetch={false} className="flex items-center gap-2 no-underline hover:underline"><CompanyLogo symbol={r.symbol} size={21}/><span className="min-w-0"><span className="block font-semibold text-[var(--ink)]">{r.symbol}{steady.has(r.symbol)&&<span className="studio-chip ml-1" data-tone="positive" title="Also on the Rising steadily list: up 40%+ over 12 months with a steady trend">Rising</span>}</span><span className="block max-w-[16rem] truncate text-[10px] font-normal muted">{companyName(r.name)}</span></span></Link></th>
     <td className="ranked-industry">{r.industry}</td>
     <td className="tabular-nums">{r.price===null?"—":<CurrencyAmount value={r.price}/>}</td>
     <td className="tabular-nums" data-tone={tone(r.change)}>{pct(r.change)}</td>
     <td className="ranked-since"><SinceNotes row={r.since}/></td>
     <td><Bar v={r.signals.profitability} label="Profit"/></td>
     <td className="tabular-nums" data-tone={tone(r.raw?.revenue_growth)}>{ratio(r.raw?.revenue_growth)}</td>
     <td className="tabular-nums">{r.raw?.pe!=null?r.raw.pe.toFixed(1):"—"}</td>
     <td className="tabular-nums" data-tone={tone(r.raw?.trend_12_1)}>{ratio(r.raw?.trend_12_1)}</td>
     <td><Bar v={r.signals.shares} label="Few new shares"/></td>
     <td><span className="steady-score" data-tone={r.score>=80?"positive":undefined}><span className="steady-bar"><i style={{width:r.score+"%"}}/></span><b>{r.score}</b></span></td>
     <td><WatchlistButton symbol={r.symbol} compact/></td>
    </tr>)}</tbody></table></div>
   :<p className="muted p-4 text-sm">{data?"No ranked stock matches these filters.":"Ranked list unavailable right now."}</p>}
   {view&&view.pages>1&&<footer className="ranked-footer"><span className="muted text-xs">{view.matches.toLocaleString("en-US")} stocks · page {view.page} of {view.pages}</span><nav className="flex gap-2">{view.page>1&&<Link className="control" prefetch={false} href={href(q,{page:view.page-1})}>Previous</Link>}{view.page<view.pages&&<Link className="control" prefetch={false} href={href(q,{page:view.page+1})}>Next</Link>}</nav></footer>}
  </section>
  <details className="muted text-xs"><summary>How this works</summary><p>Each month every US stock priced at $5 or more and trading at least $5M a day is checked using SEC filings (only what was public at the time) and its share price. <b>Only companies that made a profit over the last 12 months are ranked.</b> Each is scored on five parts: profit vs assets, revenue growth, value (earnings vs price, the inverse of P/E), 12-month price trend and few new shares. Profit, value and price trend are required; parts are compared with the same industry, except the price trend, which is compared with all stocks. The quality rank says what share of the ranked companies it beats. Tested in advance on 2022–2025: the top 20 beat the average stock by about 1.3% a month; on the 11 months after the test (Dec 2025–Oct 2026) the top 20 rose about 20% vs about 8% for the S&amp;P 500. <b>After realistic trading costs</b> (spread, price impact, broker and currency fees): holding the top 20 and replacing a stock only when it drops out of the top 40 beat the S&amp;P 500 on average (2022–2025: +69% vs +52%; Dec 2025–Oct 2026: +24% vs +8%), but the edge is not statistically certain and it trailed the S&amp;P 500 in 2017–2021. Past results are not a promise. It ranks companies; it is not a buy or sell signal. Last close and last day come from the latest completed session{data?.session?" ("+day(data.session)+")":""}.</p></details>
 </div>;
}

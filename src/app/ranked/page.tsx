import type {Metadata} from "next";
import {companyName} from "../../lib/market/company-name";
import Link from "next/link";
import {CompanyLogo} from "@/components/company-logo";
import {CurrencyAmount} from "@/components/currency";
import {WatchlistButton} from "@/components/watchlist-button";
import {SinceNotes} from "@/components/since-notes";
import {PagePurpose,purposes} from "@/components/page-purpose";
import {readMomentumLeaders,readQualityList,readRankedTrack,readEtfListings} from "@/lib/market/listing-snapshot.server";
import {MomentumLeaders} from "@/components/momentum-leaders";
import {RankedTrackCard} from "@/components/ranked-track-card";
import {RANKED_PAGE_SIZE,parseRankedQuery,rankedPage,rankedIndustryLabel,type RankedQuery,type RankedSort} from "@/lib/market/ranked-list";
import {RankedEtfs,parseEtfQuery} from "@/components/ranked-etfs";
import {RankedControls} from "@/components/ranked-controls";
import "./ranked-reference.css";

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
export default async function RankedPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const raw=await searchParams;
 const selectedView=Array.isArray(raw.view)?raw.view[0]:raw.view;
 if(selectedView==="etfs"){const query=parseEtfQuery(raw);return <RankedEtfs query={query} snapshot={await readEtfListings(query.q,query.page,query.sort)}/>;}
 const rising=selectedView==="rising";
 const q=parseRankedQuery(raw);
 const [data,track,leaders]=await Promise.all([rising?null:readQualityList(),rising?null:readRankedTrack(),readMomentumLeaders()]);
 const steady=new Set(leaders?.rows.map(r=>r.symbol)??[]);
 const tabs=<div className="rk-tabs" role="tablist" aria-label="Ranked views"><Link prefetch={false} role="tab" aria-selected="false" href="/ranked">Companies</Link><Link prefetch={false} role="tab" aria-selected="true" href="/ranked?view=rising">Rising steadily</Link></div>;
 if(rising)return <div className="rk-page rk-rising">
  {tabs}
  <PagePurpose purpose={purposes.momentum}/>
  <MomentumLeaders file={leaders}/>
 </div>;
 const view=data?rankedPage(data.rows,q):null;
 const head=(sort:RankedSort,label:string,title?:string,align?:"right")=>{const active=q.sort===sort;
  return <th scope="col" title={title} data-align={align} aria-sort={active?(q.dir==="asc"?"ascending":"descending"):"none"}><Link prefetch={false} href={href(q,{sort,dir:active&&q.dir==="desc"?"asc":"desc",page:1})}>{label}<span className="rk-sort-icon" aria-hidden="true">{active?(q.dir==="asc"?"↑":"↓"):"⇅"}</span></Link></th>;};
 const fwd=data?.forward?.top20;
 const up=data?data.rows.filter(r=>(r.change??0)>0):[],down=data?data.rows.filter(r=>(r.change??0)<0):[];
 const mean=(xs:number[])=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
 const avgUp=mean(up.map(r=>r.change as number)),avgDown=mean(down.map(r=>r.change as number)),avgScore=mean((data?.rows??[]).map(r=>r.score));
 const first=view?(view.page-1)*RANKED_PAGE_SIZE+1:0,last=view?first+view.rows.length-1:0;
 const pageList=(()=>{if(!view)return [] as (number|"gap")[];const n=view.pages,c=view.page;if(n<=7)return Array.from({length:n},(_,i)=>i+1);
  const set=new Set([1,2,3,c-1,c,c+1,n]);const list=[...set].filter(x=>x>=1&&x<=n).sort((a,b)=>a-b);const out:(number|"gap")[]=[];
  list.forEach((x,i)=>{if(i&&x-list[i-1]>1)out.push("gap");out.push(x);});return out;})();
 return <div className="rk-page">
  <header className="rk-title">
   <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7.500 4h9v5.500a4.500 4.500 0 0 1-9 0V4Z"/><path d="M7.500 6h-3v1.500a3 3 0 0 0 3.300 2.900M16.500 6h3v1.500a3 3 0 0 1-3.300 2.900M12 14v4M8.500 20h7"/></svg>
   <div><h1>Ranked Companies</h1><p>Companies ranked by research score, quality and momentum.</p></div>
  </header>
  {data&&view&&<div className="rk-kpis" aria-label="Ranking summary">
   <div className="rk-kpi"><span className="rk-kpi-icon" data-kind="total"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 3 9 4.500-9 4.500-9-4.500L12 3Z"/><path d="m3 12 9 4.500 9-4.500M3 16.500 12 21l9-4.500"/></svg></span>
    <div><small>Total Ranked</small><strong>{data.stocks.toLocaleString("en-US")}</strong></div><em className="rk-kpi-note">of {data.eligible?data.eligible.toLocaleString("en-US"):"—"} liquid</em></div>
   <div className="rk-kpi"><span className="rk-kpi-icon" data-kind="up"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg></span>
    <div><small>Top Gainers (Ranked)</small><strong>{up.length.toLocaleString("en-US")}</strong></div><em data-tone="positive">▲ {avgUp===null?"—":pct(avgUp)}</em></div>
   <div className="rk-kpi"><span className="rk-kpi-icon" data-kind="down"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M5 12l7 7 7-7"/></svg></span>
    <div><small>Top Losers (Ranked)</small><strong>{down.length.toLocaleString("en-US")}</strong></div><em data-tone="negative">▼ {avgDown===null?"—":pct(avgDown)}</em></div>
   <div className="rk-kpi"><span className="rk-kpi-icon" data-kind="score"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="9" r="6"/><path d="m8.500 14-1.500 7 5-3 5 3-1.500-7M9.500 9l1.800 1.800L14.700 7.300"/></svg></span>
    <div><small>Avg. Quality Rank</small><strong>{avgScore===null?"—":Math.round(avgScore)}/100</strong></div><em className="rk-kpi-note">as of {day(data.asof)}</em></div>
  </div>}
  <div className="rk-tabs-row">
   <div className="rk-tabs" role="tablist" aria-label="Ranked views"><Link prefetch={false} role="tab" aria-selected="true" href="/ranked">Companies</Link><Link prefetch={false} role="tab" aria-selected="false" href="/ranked?view=etfs">ETFs</Link></div>
   <div className="rk-periods" role="group" aria-label="Period" title="The list shows the last day. More periods come later.">{["1D","1W","1M","3M","YTD","1Y"].map(l=><button key={l} type="button" aria-pressed={l==="1D"} aria-disabled={l!=="1D"||undefined} tabIndex={l==="1D"?0:-1}>{l}</button>)}</div>
  </div>
  <RankedControls query={q} industries={view?.industries??[]}/>
  <section className="rk-panel" aria-label="Ranked stocks">
   {view&&view.rows.length?<div className="studio-scroll rk-scroll" tabIndex={0} role="region" aria-label="Ranked stocks table"><table className="rk-table">
    <thead><tr>{head("symbol","#","Position among all ranked stocks")}{head("symbol","Symbol")}<th scope="col">Industry</th>{head("price","Last Close",undefined,"right")}{head("change","Last Day",undefined,"right")}{head("since","Since Rank","Price change since the ranking date's close, plus notes: results filed with the SEC since then, and falls of 10% or more",  "right")}
     {head("profit","Profit","Operating profit vs assets, ranked within the industry (0–100)","right")}{head("growth","Revenue Growth","Last 12 months vs the 12 months before","right")}
     {head("pe","P/E","Price ÷ earnings over the last 12 months. Lower is cheaper; ranked within the industry","right")}{head("trend","12 Month Trend","Share price change over 12 months, skipping the latest month","right")}
     {head("shares","New Shares","Little or no new shares issued in the last year, within the industry (0–100, higher means fewer new shares)","right")}
     {head("score","Quality Rank","0–100: better than this share of all ranked US stocks","right")}<th scope="col"><span className="sr-only">Watchlist</span></th></tr></thead>
    <tbody>{view.rows.map(r=><tr key={r.symbol}>
     <td><span className="rk-rank" data-top={r.position===1||undefined}>{r.position}</span></td>
     <th scope="row"><Link href={"/stocks/"+encodeURIComponent(r.symbol)+"#quality-rank"} prefetch={false} className="rk-company" title={companyName(r.name)} aria-label={r.symbol+" · "+companyName(r.name)}><CompanyLogo symbol={r.symbol} size={30}/><span className="rk-symbol-stack"><b>{r.symbol}</b>{steady.has(r.symbol)&&<span className="rk-ticker rk-rising" title="Also on the Rising steadily list: up 40%+ over 12 months with a steady trend">Rising</span>}</span></Link></th>
     <td className="rk-industry" title={r.industry}>{rankedIndustryLabel(r.industry)}</td>
     <td className="rk-num rk-strong">{r.price===null?"—":<CurrencyAmount value={r.price}/>}</td>
     <td className="rk-num" data-tone={tone(r.change)}>{pct(r.change)}</td>
     <td className="rk-num"><SinceNotes row={r.since}/></td>
     <td className="rk-num" data-tone={r.signals.profitability==null?undefined:"positive"} title="Profit rank within the industry, 0–100">{r.signals.profitability==null?"—":Math.round(r.signals.profitability*100)}</td>
     <td className="rk-num" data-tone={tone(r.raw?.revenue_growth)}>{ratio(r.raw?.revenue_growth)}</td>
     <td className="rk-num">{r.raw?.pe!=null?r.raw.pe.toFixed(1):"—"}</td>
     <td className="rk-num" data-tone={tone(r.raw?.trend_12_1)}>{ratio(r.raw?.trend_12_1)}</td>
     <td className="rk-num" data-tone={r.signals.shares==null?undefined:"positive"} title="Fewer new shares scores higher, 0–100">{r.signals.shares==null?"—":Math.round(r.signals.shares*100)}</td>
     <td className="rk-num"><span className="rk-score" data-tone={r.score>=80?"positive":undefined}>{r.score}</span></td>
     <td><WatchlistButton symbol={r.symbol} icon/></td>
    </tr>)}</tbody></table></div>
   :<p className="muted p-4 text-sm">{data?"No ranked stock matches these filters.":"Ranked list unavailable right now."}</p>}
   {view&&view.matches>0&&<footer className="rk-footer"><span>Showing {first.toLocaleString("en-US")} – {last.toLocaleString("en-US")} of {view.matches.toLocaleString("en-US")} companies</span>
    <nav aria-label="Pages">{view.page>1?<Link prefetch={false} className="rk-page-btn" aria-label="Previous page" href={href(q,{page:view.page-1})}>‹</Link>:<span className="rk-page-btn" aria-disabled="true">‹</span>}
     {pageList.map((n,i)=>n==="gap"?<span key={"g"+i} className="rk-gap">…</span>:<Link key={n} prefetch={false} className="rk-page-btn" aria-current={n===view.page?"page":undefined} href={href(q,{page:n})}>{n}</Link>)}
     {view.page<view.pages?<Link prefetch={false} className="rk-page-btn" aria-label="Next page" href={href(q,{page:view.page+1})}>›</Link>:<span className="rk-page-btn" aria-disabled="true">›</span>}</nav></footer>}
  </section>
  <div className="rk-notes">
   <p><Link prefetch={false} href="/ranked?view=rising">Rising steadily →</Link> stocks up 40%+ over 12 months with a steady trend (watch list, not tested to beat the market).</p>
   <RankedTrackCard view={track}/>
   {data&&<p title="Tested after trading costs on 2022-2026. Fewer swaps kept more of the gain.">Tip: if you follow the top 20, replace a stock only when it falls out of the top 40. In our cost test this kept more of the gain than swapping every month.</p>}
   {data?<p>{data.stocks.toLocaleString("en-US")} profitable US companies ranked{data.eligible?" (of "+data.eligible.toLocaleString("en-US")+" liquid stocks; loss-makers are not ranked)":""} · as of {day(data.asof)} · updated monthly{fwd?" · Evidence: promising, not certain (see the track record)":""}</p>
    :<p>The ranked list is being prepared. It is published once a month.</p>}
   {data&&view&&<p className="ranked-since-note" title="Pre-registered test: selling a ranked stock right after a bad results day, 2022–2026, after costs, did worse than waiting for the monthly update.">The rank changes once a month (that is how it was tested). <b>Since Rank</b> shows what happened after {day(data.asof)}: results filed with the SEC and falls of 10% or more. These are notes, not sell signals.{view.flagged>0&&!q.flagged?<> <Link prefetch={false} href={href(q,{flagged:true,page:1})}>{view.flagged.toLocaleString("en-US")} {view.flagged===1?"stock has":"stocks have"} notes</Link></>:null}</p>}
  </div>
 <details className="muted text-xs rk-how"><summary>How this works</summary><p>Each month every US stock priced at $5 or more and trading at least $5M a day is checked using SEC filings (only what was public at the time) and its share price. <b>Only companies that made a profit over the last 12 months are ranked.</b> Each is scored on five parts: profit vs assets, revenue growth, value (earnings vs price, the inverse of P/E), 12-month price trend and few new shares. Profit, value and price trend are required; parts are compared with the same industry, except the price trend, which is compared with all stocks. The quality rank says what share of the ranked companies it beats. Tested in advance on 2022–2025: the top 20 beat the average stock by about 1.3% a month; on the 11 months after the test (Dec 2025–Oct 2026) the top 20 rose about 20% vs about 8% for the S&amp;P 500. <b>After realistic trading costs</b> (spread, price impact, broker and currency fees): holding the top 20 and replacing a stock only when it drops out of the top 40 beat the S&amp;P 500 on average (2022–2025: +69% vs +52%; Dec 2025–Oct 2026: +24% vs +8%), but the edge is not statistically certain and it trailed the S&amp;P 500 in 2017–2021. Past results are not a promise. It ranks companies; it is not a buy or sell signal. Last close and last day come from the latest completed session{data?.session?" ("+day(data.session)+")":""}.</p></details>
 </div>;
}

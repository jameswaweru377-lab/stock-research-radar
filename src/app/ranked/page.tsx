import type {Metadata} from "next";
import {companyName,shortCompanyName} from "../../lib/market/company-name";
import {businessKind} from "@/lib/business-color";
import Link from "next/link";
import {CompanyLogo} from "@/components/company-logo";
import {CurrencyAmount} from "@/components/currency";
import {WatchlistButton} from "@/components/watchlist-button";
import {SinceNotes} from "@/components/since-notes";
import {RankedPodium,type PodiumItem} from "@/components/ranked-podium";
import {readMomentumLeaders,readQualityList,readRankedTrack,readEtfListings,readStrongButDown,readStrongRising,type QualityListRow} from "@/lib/market/listing-snapshot.server";
import {StrongButDownList} from "@/components/strong-but-down";
import {StrongRisingList} from "@/components/strong-rising";
import {MomentumLeaders} from "@/components/momentum-leaders";
import {RankedTrackCard} from "@/components/ranked-track-card";
import {publication} from "@/lib/market/ranked-track";
import {RANKED_PAGE_SIZE,parseRankedQuery,rankedPage,rankedIndustryLabel,topChanges,type RankedQuery,type RankedSort} from "@/lib/market/ranked-list";
import {RankedTabs} from "@/components/ranked-tabs";
import {RankedEtfs,parseEtfQuery} from "@/components/ranked-etfs";
import {RankedControls} from "@/components/ranked-controls";
import {CompareTick,CompareTray,type CompareStock} from "@/components/ranked-compare";
import "./ranked-reference.css";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Ranked"};

const day=(iso:string)=>new Date(iso+"T12:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
const pct=(n:number|null)=>n==null||!Number.isFinite(n)?"—":(n>0?"+":n<0?"−":"")+Math.abs(n).toFixed(2)+"%";
const tone=(n:number|null|undefined)=>n==null||n===0?undefined:n>0?"positive":"negative";
const ratio=(n:number|null|undefined)=>n==null?"—":(n>0?"+":n<0?"−":"")+Math.abs(n*100).toFixed(0)+"%";

function href(q:RankedQuery,changes:Partial<RankedQuery>){
 const next={...q,...changes},p=new URLSearchParams({view:"companies"});
 if(next.q)p.set("q",next.q);if(next.industry)p.set("industry",next.industry);if(next.min)p.set("min",String(next.min));
 if(next.flagged)p.set("flagged","1");if(next.all)p.set("all","1");if(next.sort!=="score")p.set("sort",next.sort);if(next.dir!=="desc")p.set("dir",next.dir);if(next.page>1)p.set("page",String(next.page));
 const s=p.toString();return "/ranked"+(s?"?"+s:"");
}
/** The five parts of the score, with the color each keeps in the bars. */
const parts=[["profitability","Profit","#2448e8"],["growth","Growth","#5cbcf5"],["value","Value","#ffbe0b"],["trend","Trend","#cf2a6f"],["shares","Few new shares","#006d77"]] as const;
const known=(r:{signals:Record<string,number>},key:string)=>typeof r.signals[key]==="number"&&Number.isFinite(r.signals[key])?r.signals[key]:null;
/** Plain words for a company's best two parts. */
function strengths(r:{signals:Record<string,number>}){
 const best=parts.flatMap(([key,label])=>{const v=known(r,key);return v===null?[]:[{label:label.toLowerCase(),v}];}).sort((a,b)=>b.v-a.v).slice(0,2);
 return best.length?"Strongest on "+best.map(p=>p.label).join(" and "):"";
}
type ExplanationPart=typeof parts[number][0];
const explanationNames:Record<ExplanationPart,string>={
 profitability:"how much the business earns from what it owns",growth:"sales growth",value:"the price compared with earnings",
 trend:"how the share price had been moving",shares:"changes in the number of shares",
};
const explanationNumber=new Intl.NumberFormat("en-US",{maximumFractionDigits:1});
const finite=(n:number|null|undefined):n is number=>typeof n==="number"&&Number.isFinite(n);
function changeSentence(label:string,n:number,period:string){
 const magnitude=explanationNumber.format(Math.abs(n)*100);
 if(n===0)return label+" was unchanged "+period+".";
 const change=magnitude==="0"?"less than 0.1%":magnitude+"%";
 return label+(n>0?" rose ":" fell ")+change+" "+period+".";
}
function evidence(row:QualityListRow,key:ExplanationPart,strength:boolean){
 const raw=row.raw;
 switch(key){
  case "profitability":return strength?"The business earned more from its assets than most companies in the comparison.":"The business earned relatively little from its assets.";
  case "growth":{
   const n=raw?.revenue_growth;
   if(!finite(n))return strength?"Sales growth compared well with other companies.":"Sales growth lagged other companies.";
   if(n===0)return "Sales were flat compared with the previous 12 months.";
   const magnitude=explanationNumber.format(Math.abs(n)*100);
   return "Sales "+(n>0?"grew ":"fell ")+(magnitude==="0"?"less than 0.1%":magnitude+"%")+" compared with the previous 12 months.";
  }
  case "value":{
   const pe=raw?.pe;
   return finite(pe)&&pe>0
    ?"At the ranking date, its share price was "+explanationNumber.format(pe)+" times its annual earnings per share."
    :strength?"The stock's price was low compared with what the company earned, relative to others in the comparison.":"The stock's price was high compared with what the company earned, relative to others in the comparison.";
  }
  case "trend":{
   const n=raw?.trend_12_1;
   return finite(n)?changeSentence("Its share price",n,"over the 11 months before the ranking month, after adjusting for dividends and splits")
    :strength?"Its share price held up better than most over the period measured.":"Its share price held up worse than most over the period measured.";
  }
  case "shares":return strength?"The number of shares grew less than it did for most companies in the comparison.":"The number of shares grew relatively quickly.";
 }
}
function RankedExplanation({row,compact=false}:{row:QualityListRow;compact?:boolean}){
 const scored=parts.flatMap(([key])=>{
  const score=known(row,key);
  return score===null||score<0||score>1?[]:[{key,score}];
 }).sort((a,b)=>b.score-a.score);
 // Editorial bands only: these decide which facts to mention, never how a stock is scored or sorted.
 const stronger=scored.filter(p=>p.score>=0.75).slice(0,2);
 const weakest=scored.at(-1);
 const weaker=weakest&&weakest.score<=0.25&&scored[0].score!==weakest.score?weakest:undefined;
 const balanced=scored.length>0&&!stronger.length&&!weaker;
 const pe=row.raw?.pe;
 const showPriceContext=!weaker&&stronger.length>0&&!stronger.some(p=>p.key==="value")&&scored.some(p=>p.key==="value")&&finite(pe)&&pe>0;
 const missing=parts.filter(([key])=>!scored.some(p=>p.key===key)).map(([key])=>key);
 const coverage=missing.length===1
  ?(missing[0]==="growth"?"Sales growth was not available for this ranking.":"This ranking did not include a score for "+explanationNames[missing[0]]+".")
  :"We had data for "+scored.length+" of the five things this list looks at.";
 const groups=parts.flatMap(([key,label])=>{
  if(!scored.some(p=>p.key===key))return [];
  const group=row.cohorts?.[key];
  if(!group||!Number.isSafeInteger(group.n)||group.n<1||!["industry","market"].includes(group.scope))
   return [label+" comparison group unavailable"];
  return [label+" compared with "+group.n.toLocaleString("en-US")+
   (group.scope==="industry"?" in the industry":" across the market")+(group.fallback?" (industry fallback)":"")];
 });
 const panelId="rk-why-"+encodeURIComponent(row.symbol)+(compact?"-compact":"-wide");
 return <div className={"rk-why "+(compact?"rk-why-compact":"rk-why-wide")}>
  <button type="button" className="rk-why-trigger" aria-label={"Why it ranks here: "+row.symbol} popoverTarget={panelId}>Why it ranks here <span aria-hidden="true">▾</span></button>
  <div id={panelId} popover="auto" className="rk-why-panel" role="region" aria-label={"Why "+row.symbol+" ranks here"}>
  <header><strong>Why {row.symbol} ranks here</strong><button type="button" className="rk-why-close" popoverTarget={panelId} popoverTargetAction="hide" aria-label="Close explanation"><span aria-hidden="true">×</span></button></header>
  {scored.length===0&&<p>There is not enough data to explain this ranking.</p>}
  {balanced&&<p>{scored.every(p=>p.score>0.25&&p.score<0.75)?"None of the available measures stood out as especially strong or weak.":"The available measures scored alike. No single one explains its place on the list."}</p>}
  {stronger.length>0&&<p>{stronger.map(p=>evidence(row,p.key,true)).join(" ")}</p>}
  {showPriceContext&&<p>{evidence(row,"value",true)}</p>}
  {weaker&&<p><strong>What held it back: </strong>{evidence(row,weaker.key,false)}</p>}
  {scored.length>0&&missing.length>0&&<p className="rk-why-coverage">{coverage}</p>}
  {groups.length>0&&<p className="rk-why-coverage">{groups.join(". ")}.</p>}
  <Link href={"/stocks/"+encodeURIComponent(row.symbol)+"?tab=financials#company-research"} prefetch={false}>View Financials</Link>
  </div>
 </div>;
}
const compared=(r:QualityListRow&{position:number}):CompareStock=>({symbol:r.symbol,name:shortCompanyName(r.name),kind:businessKind(r.symbol,r.industry),industry:rankedIndustryLabel(r.industry),position:r.position,score:r.score,price:r.price,change:r.change,
 growth:r.raw?.revenue_growth??null,pe:r.raw?.pe??null,trend:r.raw?.trend_12_1??null,parts:parts.map(([key,label,color])=>({label,color,value:known(r,key)}))});
const nth=(n:number)=>n+(n%100>10&&n%100<14?"th":({1:"st",2:"nd",3:"rd"} as Record<number,string>)[n%10]??"th");
export default async function RankedPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const raw=await searchParams;
 const selectedView=Array.isArray(raw.view)?raw.view[0]:raw.view;
 if(selectedView==="etfs"){const query=parseEtfQuery(raw);return <RankedEtfs query={query} snapshot={await readEtfListings(query.q,query.page,query.sort,undefined,query.all)}/>;}
 // Strong and rising is the view the page opens on; old Companies links that carry its filters still open Companies.
 const companyLink=["q","industry","min","sort","dir","page","all","flagged"].some(k=>raw[k]!==undefined);
 if(selectedView==="strong"||(!selectedView&&!companyLink)){
  const file=await readStrongRising();
  const top:PodiumItem[]=(file?.rows.slice(0,3)??[]).map(r=>({symbol:r.symbol,name:shortCompanyName(r.name),note:"Up "+Math.round(r.r12*100)+"% in a year, sales up "+Math.round(r.revenueGrowth*100)+"%",score:r.score}));
  return <div className="rk-page">
   <header className="d-between" style={{alignItems:"center"}}><div className="d-col" style={{gap:10}}><h1 className="d-h1">Strong and rising</h1><p className="d-lede">Companies rising over the past month, 3, 6 and 12 months, with growing sales and profit. Built after each trading day.</p></div><RankedTabs view="strong"/></header>
   {top.length===3&&<RankedPodium items={top}/>}
   <StrongRisingList file={file}/>
  </div>;
 }
 if(selectedView==="down"){
  const file=await readStrongButDown();
  const top:PodiumItem[]=(file?.rows.slice(0,3)??[]).map(r=>({symbol:r.symbol,name:shortCompanyName(r.name),note:Math.round(-r.fromHigh*100)+"% below its 1-year high",score:Math.round(r.rankedScore)}));
  return <div className="rk-page">
   <header className="d-between" style={{alignItems:"center"}}><div className="d-col" style={{gap:10}}><h1 className="d-h1">Strong but down</h1><p className="d-lede">Big, profitable companies trading well below their high of the past year. Built after each trading day.</p></div><RankedTabs view="down"/></header>
   {top.length===3&&<RankedPodium items={top}/>}
   <StrongButDownList file={file}/>
  </div>;
 }
 const rising=selectedView==="rising";
 const q=parseRankedQuery(raw);
 const [data,track,leaders]=await Promise.all([rising?null:readQualityList(),rising?null:readRankedTrack(),readMomentumLeaders()]);
 const steady=new Set(leaders?.rows.map(r=>r.symbol)??[]);
 if(rising){
  const top:PodiumItem[]=[...(leaders?.rows??[])].sort((a,b)=>b.score-a.score||a.symbol.localeCompare(b.symbol)).slice(0,3).map(r=>({symbol:r.symbol,name:shortCompanyName(r.name),note:r.r12==null?"Legacy lookback unverified":"Up "+Math.round(r.r12_1*100)+"% excluding the latest month",score:r.score}));
  return <div className="rk-page rk-rising">
   <header className="d-between" style={{alignItems:"center"}}><div className="d-col" style={{gap:10}}><h1 className="d-h1">Rising steadily</h1><p className="d-lede">Strong stocks that have climbed steadily for months, scored on a smooth, risk-adjusted rise.</p></div><RankedTabs view="rising"/></header>
   {top.length===3&&<RankedPodium items={top}/>}
   <MomentumLeaders file={leaders}/>
  </div>;
 }
 const view=data?rankedPage(data.rows,q):null;
 const head=(sort:RankedSort,label:string,title?:string,align?:"right")=>{const active=q.sort===sort;
  return <th scope="col" title={title} data-align={align} aria-sort={active?(q.dir==="asc"?"ascending":"descending"):"none"}><Link prefetch={false} href={href(q,{sort,dir:active&&q.dir==="desc"?"asc":"desc",page:1})}>{label}<span className="rk-sort-icon" aria-hidden="true">{active?(q.dir==="asc"?" ↑":" ↓"):""}</span></Link></th>;};
 const fwd=data?.forward?.top20;
 const first=view?(view.page-1)*RANKED_PAGE_SIZE+1:0,last=view?first+view.rows.length-1:0;
 const pageList=(()=>{if(!view)return [] as (number|"gap")[];const n=view.pages,c=view.page;if(n<=7)return Array.from({length:n},(_,i)=>i+1);
  const set=new Set([1,2,3,c-1,c,c+1,n]);const list=[...set].filter(x=>x>=1&&x<=n).sort((a,b)=>a-b);const out:(number|"gap")[]=[];
  list.forEach((x,i)=>{if(i&&x-list[i-1]>1)out.push("gap");out.push(x);});return out;})();
 const defaultView=q.page===1&&q.sort==="score"&&q.dir==="desc"&&!q.q&&!q.industry&&!q.min&&!q.flagged&&!q.all;
 const selected=data?.selectedTop?new Set(data.selectedTop):null;
 const podiumRows=defaultView&&view?(selected?view.rows.filter(r=>selected.has(r.symbol)):view.rows).slice(0,3):[];
 const podium=podiumRows.length?podiumRows:null;
 const changes=defaultView&&data?topChanges(data.rows,data.previousTop?.symbols,20,data.selectedTop):null;
 const sized=!!data?.rows.some(r=>r.listed===false),guarded=!!data?.rows.some(r=>r.belowAverage===true),listedCount=data?data.rows.filter(r=>r.listed!==false).length:0;
 return <div className="rk-page">
  <header className="d-between" style={{alignItems:"center"}}>
   <div className="d-col" style={{gap:10}}><h1 className="d-h1">Profitable companies at a fair price</h1><p className="d-lede">{data?(sized?listedCount.toLocaleString("en-US")+" profitable US companies worth $2B or more, scored on profit, growth, value, price trend and few new shares."+(selected?" The top selection has at most 3 from one known industry.":"")+(guarded?" Companies below their 10-month average price come after the rest.":""):data.stocks.toLocaleString("en-US")+" profitable US companies, scored on profit, growth, value, price trend and few new shares.")+" Data through "+day(data.asof)+". "+publication(data.publishedAt,data.generatedAt)+".":"Profitable US companies, scored on profit, growth, value, price trend and few new shares. Updated once a month."}</p></div>
   <RankedTabs view="companies"/>
  </header>
  {data&&!data.shareBasis&&<p className="d-note">Share counts in this ranking were not adjusted for stock splits, so for a company that split, &quot;few new shares&quot;, P/E and company size can be wrong.</p>}
  {podium&&<ol className="rk-podium" aria-label="Top three">{podium.map(r=><li key={r.symbol} data-kind={businessKind(r.symbol,r.industry)} data-place={r.position}><Link prefetch={false} href={"/stocks/"+encodeURIComponent(r.symbol)+"#quality-rank"}>
   <span className="rk-podium-top"><b>{shortCompanyName(r.name)}</b><i>{["1st","2nd","3rd"][r.position-1]}</i><small>{strengths(r)}</small></span>
   <span className="rk-podium-score"><strong>{r.score}</strong> of 100</span></Link></li>)}</ol>}
  {data&&!selected&&defaultView&&<p className="d-note">This is the earlier monthly ranking, dated {day(data.asof)}. The new rules use the full score before rounding and select at most three companies per industry. They take effect when the next monthly ranking is published.</p>}
  {selected&&selected.size<20&&defaultView&&<p className="d-note">The top selection has {selected.size} of 20 companies. {20-selected.size} slots are unfilled under the industry rules. The full browse list is below.</p>}
  {changes&&data?.previousTop&&<section className="rk-changes" aria-labelledby="rk-changes-title"><div className="d-between"><h2 id="rk-changes-title" className="d-h2">{selected?"What changed in the top 20":"Historical top 20 changes"}</h2><span className="d-note">{day(data.previousTop.asof)} to {day(data.asof)}. {selected?"Both months use the same industry cap and ranking rules.":"Earlier ranking rules."}</span></div>
   {([["good","New in the top 20",changes.entered],["health","Dropped out",changes.left]] as const).map(([kind,title,list])=><div key={title} data-kind={kind}><h3>{title}<span>{list.length}</span></h3>{list.length?<ul>{list.map(c=><li key={c.symbol}><Link prefetch={false} href={"/stocks/"+encodeURIComponent(c.symbol)+"#quality-rank"}><CompanyLogo symbol={c.symbol} size={32}/><span><b>{shortCompanyName(c.name)}</b><small>{c.position?(kind==="good"?nth(c.position):(selected?"Browse rank ":"Now ")+nth(c.position)):"No longer ranked"}</small></span></Link></li>)}</ul>:<p>No one this month.</p>}</div>)}
  </section>}
  <div className="d-between" style={{alignItems:"center"}}><h2 className="d-h2">{podium?"The full list":"Companies"}</h2><ul className="d-legend" aria-label="What the colored bars mean">{parts.map(([key,label,color])=><li key={key}><i style={{background:color}}/>{label}</li>)}</ul></div>
  <RankedControls query={q} industries={view?.industries??[]}/>
  <section className="rk-panel" aria-label="Ranked stocks">
   {view&&view.rows.length?<div className="studio-scroll rk-scroll" tabIndex={0} role="region" aria-label="Ranked stocks table"><table className="rk-table rk-stocks d-table">
    <thead><tr><th scope="col"><span className="sr-only">Compare</span></th><th scope="col" title="Position among all ranked stocks">#</th>{head("symbol","Company")}<th scope="col" data-left>Industry</th>{head("price","Last close",undefined,"right")}{head("change","Last day",undefined,"right")}{head("since","Since ranking","Price change since the ranking date's close, plus notes: results filed with the SEC since then, and falls of 10% or more",  "right")}
     {head("growth","Sales growth","Last 12 months vs the 12 months before","right")}
     {head("pe","P/E","Price ÷ earnings over the last 12 months. Lower is cheaper; industry rank with market fallback for fewer than five values","right")}{head("trend","12–1 months","Share price change over 12 months, skipping the latest month","right")}
     <th scope="col" data-left title="Each part is a rank from 0 to 100. A longer piece means a better rank on that part.">What makes the score</th>
     {head("score","Score","0–100: better than this share of all ranked US stocks","right")}<th scope="col"><span className="sr-only">Watchlist</span></th></tr></thead>
    <tbody>{view.rows.map(r=><tr key={r.symbol}>
     <td><CompareTick stock={compared(r)}/></td>
     <td><span className="rk-rank" data-top={r.position===1||undefined}>{r.position}</span></td>
     <th scope="row"><Link href={"/stocks/"+encodeURIComponent(r.symbol)+"#quality-rank"} prefetch={false} className="rk-company" title={companyName(r.name)} aria-label={r.symbol+" · "+companyName(r.name)}><CompanyLogo symbol={r.symbol} size={40}/><span className="rk-symbol-stack"><b>{shortCompanyName(r.name)}</b><small>{r.symbol}</small>{selected?.has(r.symbol)&&<small className="rk-ticker" title="In the diversified top selection">Top selection</small>}{steady.has(r.symbol)&&<span className="rk-ticker rk-rising" title="Also on the Rising steadily list: up 40%+ over 12 months with a steady trend">Rising</span>}{r.belowAverageNow&&!r.belowAverage?<span className="rk-ticker rk-below" title="Its latest price is under its average of the last 10 months. The rank still uses the month-end price, so it may move down at the next monthly update.">Below avg now</span>:r.belowAverage&&<span className="rk-ticker rk-below" title="Below its average price of the last 10 months at the month end, so listed after the companies that are not">Below avg</span>}</span></Link><RankedExplanation row={r} compact/></th>
     <td data-left className="rk-industry" title={r.industry}>{rankedIndustryLabel(r.industry)}</td>
     <td className="rk-num rk-strong">{r.price===null?"—":<CurrencyAmount value={r.price}/>}</td>
     <td className="rk-num" data-tone={tone(r.change)}>{pct(r.change)}</td>
     <td className="rk-num"><SinceNotes row={r.since}/></td>
     <td className="rk-num" data-tone={tone(r.raw?.revenue_growth)}>{ratio(r.raw?.revenue_growth)}</td>
     <td className="rk-num">{r.raw?.pe!=null?r.raw.pe.toFixed(1):"—"}</td>
     <td className="rk-num" data-tone={tone(r.raw?.trend_12_1)}>{ratio(r.raw?.trend_12_1)}</td>
     <td data-left><span className="rk-parts" role="img" aria-label={parts.map(([key,label])=>label+" "+(known(r,key)===null?"unknown":Math.round(known(r,key)!*100))).join(", ")} title={parts.map(([key,label])=>label+": "+(known(r,key)===null?"—":Math.round(known(r,key)!*100))).join("\n")}>{parts.map(([key,,color])=>known(r,key)!==null&&<i key={key} style={{width:known(r,key)!*20+"%",background:color}}/>)}</span><RankedExplanation row={r}/></td>
     <td className="rk-num"><span className="rk-score" data-tone={r.score>=80?"positive":undefined}>{r.score}</span></td>
     <td><WatchlistButton symbol={r.symbol} icon/></td>
    </tr>)}</tbody></table></div>
   :<p className="muted p-4 text-sm">{data?"No ranked stock matches these filters.":"Ranked list unavailable right now."}</p>}
   {view&&view.matches>0&&<footer className="rk-footer"><span>Showing {first.toLocaleString("en-US")} – {last.toLocaleString("en-US")} of {view.matches.toLocaleString("en-US")} companies</span>
    <nav aria-label="Pages">{view.page>1?<Link prefetch={false} className="rk-page-btn" aria-label="Previous page" href={href(q,{page:view.page-1})}>‹</Link>:<span className="rk-page-btn" aria-disabled="true">‹</span>}
     {pageList.map((n,i)=>n==="gap"?<span key={"g"+i} className="rk-gap">…</span>:<Link key={n} prefetch={false} className="rk-page-btn" aria-current={n===view.page?"page":undefined} href={href(q,{page:n})}>{n}</Link>)}
     {view.page<view.pages?<Link prefetch={false} className="rk-page-btn" aria-label="Next page" href={href(q,{page:view.page+1})}>›</Link>:<span className="rk-page-btn" aria-disabled="true">›</span>}</nav></footer>}
  </section>
  <CompareTray/>
  <div className="rk-notes">
   <div className="d-block" data-kind="money" data-soft><RankedTrackCard view={track}/><Link className="d-link" href="/track-record">See every test result</Link></div>
   <div className="d-block" data-kind="shop" data-soft><h2 className="d-h2">How holdings change</h2><p>The current practice portfolio considers eligible top-40 holdings first, then fills up to 20 slots in list order. It allows three slots per known industry. Unknown industries are excluded. Empty slots stay in cash. Stocks below their 10-month average come later in the list.</p></div>
  </div>
  {data&&view&&<p className="d-note"><b>Since ranking</b> shows what happened after {day(data.asof)}: results filed with the SEC and falls of 10% or more. These are notes, not sell signals.{fwd?" Rank-close changes may predate publication. They are diagnostic only.":""}{view.flagged>0&&!q.flagged?<> <Link prefetch={false} href={href(q,{flagged:true,page:1})}>{view.flagged.toLocaleString("en-US")} {view.flagged===1?"stock has":"stocks have"} notes</Link>.</>:null}{view.smaller>0?<> {q.all?<>Smaller companies (under $2B) are shown after the list. <Link prefetch={false} href={href(q,{all:false,page:1})}>Hide them</Link>.</>:<>{view.smaller.toLocaleString("en-US")} smaller {view.smaller===1?"company":"companies"} (under $2B) {view.smaller===1?"is":"are"} scored but left out. <Link prefetch={false} href={href(q,{all:true,page:1})}>Show them</Link>.</>}</>:null}</p>}
  {!data&&<p className="d-note">The ranked list is being prepared. It is published once a month.</p>}
 <details className="rk-how"><summary>How this works</summary><p>Each month the available universe of US stocks priced at $5 or more and trading at least $5M a day is checked using SEC filings (only what was public at the time) and its share price. <b>Only companies that made a profit over the last 12 months are ranked.</b> Each is scored on five parts: profit vs assets, revenue growth, value (earnings vs price, the inverse of P/E), price trend over the 11 months before the ranking month and few new shares. Profit, value and price trend are required; industry ranks need at least five values, otherwise they use the wider market. Price trend always uses the wider market. The quality rank says what share of the ranked companies it beats. <b>The default list shows companies worth $2B or more</b> when that filter is present in the published ranking; smaller companies can be shown separately. In a ranking with the new selection, at most three names per known industry are selected, and names with unknown industries are browse-only. Legacy figures below are unverified and use earlier portfolio rules; they do not test this corrected order or capped paper method. Tested in advance in Dec 2026, after trading costs, holding the top 20 and swapping only when a stock leaves the top 40: +56% vs +52% for the S&amp;P 500 in 2022–2025, and +34% vs +8% in Dec 2025–Oct 2026, with a smaller largest fall than before. This edge is not statistically certain, and the list trailed the S&amp;P 500 in 2017–2021. Earlier reports show +69% and disagree on the later period (+23% or +24%). The difference remains unresolved. <b>Since Dec 2026, companies trading below their average price of the last 10 months come after the rest.</b> On the same test this made +72% in 2022–2025 and +38% in Dec 2025–Oct 2026, with a smaller largest fall (−21% vs −23%). The rule was picked after seeing those results, so it is being re-tested on new months from Nov 2026 and will be dropped if it falls behind. The rank uses month-end prices, as tested; a <b>Below avg now</b> tag warns when a company&apos;s latest price has fallen under its 10-month average since then, without changing its rank. Earlier tests of the score, on 2022–2025: the top 20 beat the average stock by about 1.3% a month; on the 11 months after the test (Dec 2025–Oct 2026) the top 20 rose about 20% vs about 8% for the S&amp;P 500. <b>After realistic trading costs</b> (spread, price impact, broker and currency fees): holding the top 20 and replacing a stock only when it drops out of the top 40 beat the S&amp;P 500 on average (2022–2025: +69% vs +52%; Dec 2025–Oct 2026: +24% vs +8%), but the edge is not statistically certain and it trailed the S&amp;P 500 in 2017–2021. Past results are not a promise. It ranks companies; it is not a buy or sell signal. Last close and last day come from the latest completed session{data?.session?" ("+day(data.session)+")":""}.</p></details>
 </div>;
}

"use client";
import Link from "next/link";
import { LifecyclePhaseCard } from "./lifecycle-phase-card";
import {QualityRankCard} from "./quality-rank";
import type {QualityRank} from "../lib/market/listing-snapshot.server";
import { useEffect,useRef,useState } from "react";
import { CompanyLogo } from "./company-logo";
import { businessKind } from "../lib/business-color";
import { useDisplayQuotes } from "./use-display-quotes";
import { FairValueEstimate } from "./fair-value-estimate";
import { LunaStockNotes } from "./luna-stock-notes";
import { InsiderActivity } from "./insider-activity";
import { IndexComparison } from "./index-comparison";
import { useSymbolResearch,displayPrice,signedValue,movement,symbolIdentity,symbolFacts,SymbolFacts,periodReturn,periodSeries,withLivePoint,compactNumber,UpcomingEarnings } from "./symbol-research";
import {useExtendedHours} from "./use-extended-hours";
import {useLiveIntraday} from "./use-live-intraday";
import {MoverInstrument} from "./mover-reference-workspace";
import {StockTabCard} from "./stock-tab-card";
import {BusinessFundamentalsCard} from "./business-fundamentals-card";
import {AnalystCard} from "./analyst-card";
import {GrowthCard,PeerSummaryCard,YearRangeCard} from "./stock-extras-cards";
import {PaperPicksCard} from "./paper-picks-card";
import {mergeHistoryBars} from "../lib/market/chart-history-page";
import {SafetyExit,RiskChecks} from "./copilot/overview-copilot";
import {useCopilotReading} from "./copilot/trade-check";
import {companyName} from "../lib/market/company-name";
import {formatTrend,factProvenance} from "../lib/facts/format";
import { OverviewAreaChart } from "./overview-area-chart";
import { useSplitHistory } from "./use-split-history";
import { ReverseSplitBadge, SplitAdjustedNote } from "./split-notes";
import type { ChartRange } from "../lib/market/chart-tools";
import {dailyIndicators} from "../lib/market/daily-indicators";
import { officialCalendar } from "../lib/calendar/earnings";
import type { ChartBar } from "../lib/market/chart-intervals";
import type { OverviewDayMove } from "../lib/market/overview-day-move";
import type { DisplayQuote } from "../lib/market/display-quote";
import type { SnapshotSymbolRow } from "../lib/market/listing-snapshot";
import type { MarketListing } from "../lib/market/listing-browser";
import { CompanyNewsTab } from "./company-news-tab";
import type { SecFinancialFact } from "../lib/sec/types";
import { standaloneQuarters } from "../lib/sec/recent-quarters";

export const overviewRanges:readonly [ChartRange,string][]=[["1D","1 day"],["5D","5 days"],["1M","1 month"],["3M","3 months"],["6M","6 months"],["YTD","This year"],["1Y","1 year"],["5Y","5 years"],["All","All"]];
type History=Record<string,SecFinancialFact[]>;
export function financialSeries(history:History,quarterly:boolean){
 const duration=(f:SecFinancialFact)=>f.start?(Date.parse(f.end)-Date.parse(f.start))/86400000:-1;
 const values=new Map<string,{date:string;revenue?:number;netIncome?:number;derived?:boolean}>();
 for(const metric of ["revenue","netIncome"] as const){
  // Quarters include each fourth quarter, which companies report only inside the full year.
  if(quarterly){for(const q of standaloneQuarters(history,metric)){const row=values.get(q.end)??{date:q.end};row[metric]=q.value;if(q.derived)row.derived=true;values.set(q.end,row);}continue;}
  for(const f of history[metric]??[]){
   if(f.unit!=="USD"||!Number.isFinite(f.value)||!(f.fiscalPeriod==="FY"&&duration(f)>=330&&duration(f)<=380))continue;
   const row=values.get(f.end)??{date:f.end};if(row[metric]===undefined)row[metric]=f.value;values.set(f.end,row);
  }
 }
 // Five fiscal years, or the last six standalone quarters.
 return [...values.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(quarterly?-6:-5);
}
export function seasonalSeries(bars:ChartBar[]){
 const groups=new Map<string,ChartBar[]>();
 for(const b of bars)if(b.close>0&&Number.isFinite(b.close)){const year=b.timestamp.slice(0,4);const records=groups.get(year)??[];records.push(b);groups.set(year,records);}
 return [...groups].sort(([a],[b])=>a.localeCompare(b)).slice(-3).flatMap(([year,list])=>list.length>=2&&list[0].timestamp.slice(5,7)==="01"&&Number(list[0].timestamp.slice(8,10))<=7?[{year,points:list.map(b=>({day:(Date.parse("2000-"+b.timestamp.slice(5,10))-Date.parse("2000-01-01"))/86400000,change:(b.close/list[0].close-1)*100}))}]:[]);
}
function FinancialBars({history}:{history:History}){
 const [quarterly,setQuarterly]=useState(false),rows=financialSeries(history,quarterly),max=Math.max(1,...rows.flatMap(r=>[Math.abs(r.revenue??0),Math.abs(r.netIncome??0)]));
 return <section id="financials" className="radar-overview-section"><div className="radar-overview-section-title"><h2>Financials</h2><div role="group" aria-label="Reporting frequency"><button aria-pressed={!quarterly} onClick={()=>setQuarterly(false)}>Annual</button><button aria-pressed={quarterly} onClick={()=>setQuarterly(true)}>Quarterly</button></div></div>
 {rows.length?<><div className="radar-financial-bars">{rows.map(row=><div key={row.date}><small>{row.date}</small>{(["revenue","netIncome"] as const).map(key=>row[key]===undefined?null:<div key={key} className="radar-financial-row"><span>{key==="netIncome"?"Net income":"Revenue"}</span><div className="radar-financial-track"><i data-metric={key} data-move={movement(row[key])} style={{width:Math.abs(row[key]!)/max*100+"%"}}/></div><strong>{compactNumber(row[key]!)} USD</strong></div>)}</div>)}</div><p className="muted">Reported SEC EDGAR periods. Negative income is labelled as a loss; no estimates.{quarterly&&rows.some(r=>r.derived)&&" A fourth quarter is the full year less its first three quarters."}</p></>:<p className="muted">No comparable reported periods.</p>}</section>;
}
function Seasonals({bars}:{bars:ChartBar[]}){
 const series=seasonalSeries(bars),values=series.flatMap(s=>s.points.map(p=>p.change)),min=Math.min(0,...values),max=Math.max(1,...values),h=200,y=(v:number)=>h-16-(v-min)/(max-min)*(h-32);
 if(!series.length)return null;
 return <section id="seasonals" className="radar-overview-section"><h2>Year by year</h2><svg className="radar-seasonal-chart" viewBox="0 0 700 220" role="img" aria-label="Returns from each year's first observed trading session"><line x1="36" x2="688" y1={y(0)} y2={y(0)} stroke="var(--line)" strokeDasharray="4 4"/>{series.map((s,i)=><polyline key={s.year} stroke={["var(--sub)","var(--accent)","var(--green)"][i]} strokeWidth="2" fill="none" points={s.points.map(p=>36+p.day/365*652+","+y(p.change)).join(" ")}/>)}{["Jan","Apr","Jul","Oct","Dec"].map((v,i)=><text key={v} x={36+i*163} y="214" fontSize="12" fill="var(--sub)" textAnchor={i===4?"end":"start"}>{v}</text>)}<text x="2" y="15" fontSize="12" fill="var(--sub)">{max.toFixed(0)}%</text><text x="2" y={h-8} fontSize="12" fill="var(--sub)">{min.toFixed(0)}%</text></svg><div className="radar-seasonal-legend">{series.map((s,i)=><span key={s.year} style={{color:["var(--sub)","var(--accent)","var(--green)"][i]}}>{s.year}</span>)}</div><p className="muted">Split-adjusted daily closes, normalized to the first observed trading session of each year. Historical context only.</p></section>;
}
type PeerData={peers:MarketListing[];session:string;basis?:"industry"|"sector";industry?:string};
/** Say how the peers were picked: same SEC industry when enough companies share it, else the broad sector. */
export const peerBasisLabel=(data:Pick<PeerData,"basis"|"industry">)=>data.basis==="industry"&&data.industry?"Same SEC industry: "+data.industry:"Same sector";
function SymbolPeers({data}:{data?:PeerData}){
 const scroll=useRef<HTMLDivElement>(null);
 if(!data?.peers.length)return null;
 return <section className="radar-overview-section" aria-label="Peers for comparison"><div className="radar-overview-section-title"><h2>Similar companies</h2><div><button aria-label="Previous peers" onClick={()=>scroll.current?.scrollBy({left:-400,behavior:"smooth"})}>‹</button><button aria-label="Next peers" onClick={()=>scroll.current?.scrollBy({left:400,behavior:"smooth"})}>›</button></div></div><p className="muted">{peerBasisLabel(data)} · completed SIP session {data.session} · ranked by volume</p><div ref={scroll} className="radar-peer-cards">{data.peers.map(p=><Link key={p.symbol} data-kind={businessKind(p.symbol,p.sector)} href={"/stocks/"+encodeURIComponent(p.symbol)} prefetch={false}><div><CompanyLogo symbol={p.symbol} size={32}/><strong>{p.symbol}</strong></div><small className="muted">{companyName(p.name)}</small><strong>{displayPrice(p.session?.close)} USD</strong><span data-move={movement(p.session?.change)}>{signedValue(p.session?.change,"%")}</span></Link>)}</div></section>;
}
export function SymbolOverview({symbol,initialQuote,listing,peerData,quality,initialTab}:{symbol:string;initialTab?:"financials";initialQuote?:DisplayQuote|null;listing?:SnapshotSymbolRow;peerData?:PeerData;quality?:QualityRank|null}){
 const updated=useDisplayQuotes([symbol],initialQuote)[symbol],quote=updated??initialQuote,research=useSymbolResearch(symbol,true,quote?.date),identity=symbolIdentity(symbol,research?.sec,listing),name=companyName(identity.name);
 const copilot=useCopilotReading(symbol,true),reading=copilot.reading;
 const [range,setRange]=useState<ChartRange>("1D"),[intraday,setIntraday]=useState<{symbol:string;session:string;bars:ChartBar[];source:string|null}|null>(null);
 const session=quote?.date??null;
 const extended=useExtendedHours(symbol,session);
 const live=useLiveIntraday(symbol,session),liveLast=live?.bars.at(-1)??null;
 const trade=reading?.live??null,livePrice=liveLast?trade?.price??liveLast.close:null;
 useEffect(()=>{if(!session)return;const c=new AbortController();void fetch("/api/market/overview-history?"+new URLSearchParams({symbol,kind:"intraday",session}),{signal:c.signal,cache:"no-store"}).then(r=>r.ok?r.json():null).then(d=>{if(!c.signal.aborted)setIntraday({symbol,session,bars:d?.status==="ok"&&d.session===session?d.bars:[],source:d?.source??null});}).catch(()=>{if(!c.signal.aborted)setIntraday({symbol,session,bars:[],source:null});});return()=>c.abort();},[symbol,session]);
 const splitReading=useSplitHistory(symbol);
 const daily=research?.bars??[],series=range==="1D"?(live?live.bars:intraday?.symbol===symbol&&intraday.session===session?mergeHistoryBars(extended?.bars??[],intraday.bars):[]):periodSeries(daily,range);
 const facts=symbolFacts(research?.sec,quote),profile=[...(identity.sector?[{label:"Sector",value:identity.sector}]:[]),...(identity.industry?[{label:"Industry",value:identity.industry}]:[]),...(identity.cik?[{label:"SEC CIK",value:identity.cik}]:[])];
 const financial=!!research?.sec&&(financialSeries(research.sec.history,false).length>0||financialSeries(research.sec.history,true).length>0);
 const earnings=officialCalendar(new Date()).some(r=>r.symbol===symbol&&r.kind.toLowerCase().includes("earnings"));
 const dailySession=research?.session,completedDaily=daily.filter(b=>!!dailySession&&b.timestamp.slice(0,10)<=dailySession),indicators=dailyIndicators(completedDaily);
 const renderChart=(dayMove:OverviewDayMove|null)=>{
  const oneDay=range==="1D",plottedSession=live?.date??(intraday?.symbol===symbol?intraday.session:null);
  const reference=oneDay&&dayMove?.session===plottedSession?dayMove:null;
  // Longer periods end at the same price as the headline and the 1-day return.
  const points=withLivePoint(daily,dayMove),performance=(r:ChartRange)=>r==="1D"?dayMove?.percent??null:periodReturn(points,r);
  const source=oneDay?(live?live.source:(intraday?.source??"Price history")+(extended?.bars.length?" · extended hours (15-min delayed)":"")):research?.source;
  const caption=oneDay?dayMove?.description:undefined;
  const referenceWarning=oneDay?(dayMove
   ?plottedSession&&dayMove.session!==plottedSession?"Chart bars are from "+plottedSession+".":undefined
   :"1-day return unavailable: no comparable trade and previous close."):undefined;
  return <section className="radar-overview-price-card">
   <OverviewAreaChart symbol={symbol} bars={oneDay?series:periodSeries(points,range)} extendedHours={oneDay} source={source}
    previousClose={reference?.previousClose} previousCloseDate={reference?.previousCloseAsOf}
    referenceLabel={reference?.referenceLabel} referenceCaption={caption} referenceWarning={referenceWarning}
    change={oneDay?(reference?.percent??null):performance(range)} splits={splitReading.splits} today={splitReading.today}
    fullHref={"/chart/"+encodeURIComponent(symbol)}
    loading={oneDay?!live&&Boolean(session)&&(intraday?.symbol!==symbol||intraday?.session!==session):!research?.historyLoaded}/>
   <div className="radar-overview-ranges" role="group" aria-label="Chart period">{overviewRanges.map(([r,label])=>{
    const move=performance(r);
    return <button key={r} aria-pressed={r===range} onClick={()=>setRange(r)}><span>{label}</span>
     <strong data-move={movement(move)} title={move===null?(r==="1D"?"No comparable trade and previous close":"Insufficient verified history"):undefined}>{signedValue(move,"%")}</strong></button>;
   })}</div>
   <div className="radar-overview-split-notes"><ReverseSplitBadge warning={splitReading.warning}/><SplitAdjustedNote splits={splitReading.splits} status={splitReading.status}/></div>
  </section>;
 };
 return <article className="radar-symbol-overview" id="overview">
 <div className="stock-top"><MoverInstrument symbol={symbol} initialQuote={initialQuote} chart={renderChart}/></div>
 <div className="stock-lower">
 <div className="stock-lower-main">
 <StockTabCard key={symbol+":"+(initialTab??"compare")} initialTab={initialTab} tabs={[
 {key:"compare",label:"Compare",show:true,node:<><PeerSummaryCard own={quote?.changePercent} peers={peerData?.peers.map(p=>p.session?.change)??[]} basis={peerData?peerBasisLabel(peerData):""}/><IndexComparison symbol={symbol} session={research?.historyLoaded?research.session:null} bars={daily}/><SymbolPeers data={peerData}/></>},
 {key:"stats",label:"Key stats",show:completedDaily.length>0||!!reading?.trend||!!facts.length||daily.length>=20,node:<><YearRangeCard bars={daily} price={live&&livePrice!==null?livePrice:quote?.price??null}/>{(completedDaily.length>0||reading?.trend)&&<section id="technicals" className="radar-overview-section"><h2>Trend and indicators{completedDaily.length>0&&<> at the {new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",timeZone:"UTC"}).format(new Date(completedDaily.at(-1)!.timestamp))} close</>}</h2><dl className="radar-trend-rows">{reading?.trend&&<><div title={factProvenance(reading.trend.ma50)}><dt>50-day</dt><dd>{formatTrend(reading.trend.ma50,50)}</dd></div><div title={factProvenance(reading.trend.ma200)}><dt>200-day</dt><dd>{formatTrend(reading.trend.ma200,200)}</dd></div></>}</dl><div style={{overflowX:"auto"}}><table><thead><tr><th>Indicator</th><th>Value</th><th>Against that close</th></tr></thead><tbody>{indicators.map(i=><tr key={i.name}><td>{i.name}</td><td>{i.value===null?"Unavailable":i.value.toFixed(2)+(i.unit==="%"?"%":i.unit==="USD"?" USD":"")}</td><td>{i.interpretation}</td></tr>)}</tbody></table></div><p className="muted">{research?.source??"Price history"} · completed daily bars through {completedDaily.at(-1)?.timestamp.slice(0,10)??"unavailable"}.</p><p className="muted">Completed days only. Describes the past.</p></section>}{!!facts.length&&<section className="radar-overview-section" id="key-stats"><h2>Key stats</h2><SymbolFacts facts={facts}/><p className="muted">SEC reported periods; estimated market cap and P/E use the completed SIP price. Reported per-share figures are not independently split-adjusted.</p></section>}</>},
 {key:"financials",label:"Financials",show:initialTab==="financials"||financial||!!research?.sec||!!research?.secLoaded,node:<>{!research?.sec&&!research?.secLoaded
 ? <p className="muted" role="status">Loading financials…</p>
 : <BusinessFundamentalsCard history={research?.sec?.history??null} retrievedAt={research?.sec?.retrievedAt??null}/>}{research?.sec&&<LifecyclePhaseCard history={research.sec.history} sic={research.sec.identity?.sic??null} entityType={research.sec.identity?.entityType??null} symbol={symbol} name={name} price={quote?.price??null} priceDate={quote?.date??null} trail={research.sec.lifecycleHistory??[]}/>}{financial&&<details className="radar-overview-section"><summary>More growth and profitability measures</summary><GrowthCard rows={financialSeries(research!.sec!.history,false)}/></details>}{research?.sec&&research.sec.identity?.entityType==="operating"&&!research.sec.identity.sic.startsWith("6")&&<FairValueEstimate history={research.sec.history} close={quote??null} asOf={quote?.date??research.sec.retrievedAt.slice(0,10)}/>}{financial&&<FinancialBars history={research!.sec!.history}/>}</>},
 {key:"analysts",label:"Analysts",show:true,node:<AnalystCard symbol={symbol} price={live&&livePrice!==null?livePrice:quote?.price??null}/>},
 {key:"quality",label:"Quality score",show:!!quality,node:<>{quality&&<QualityRankCard data={quality}/>}</>},
 {key:"practice",label:"Practice",show:true,node:<PaperPicksCard symbol={symbol} price={live&&livePrice!==null?livePrice:quote?.price??null} live={Boolean(live&&livePrice!==null)} feed={live?.feed}/>},
 {key:"news",label:"News",show:true,node:<CompanyNewsTab key={symbol} symbol={symbol}/>},
 {key:"risk",label:"Risk check",show:!!reading,node:<>{reading&&<RiskChecks reading={reading}/>}{reading&&<SafetyExit key={symbol} reading={reading}/>}</>},
]}/>
 <LunaStockNotes symbol={symbol}/>
 {research?.sec?.identity?.entityType==="operating"&&<InsiderActivity symbol={symbol} ready={research.secLoaded}/>}
 <Seasonals bars={daily}/>
 <section className="radar-overview-section"><h2>Frequently asked questions</h2><details><summary>What is {symbol}?</summary><p>{name}{identity.exchange?" is listed on "+identity.exchange:"."}{identity.sector?" Sector: "+identity.sector+".":""}</p></details><details><summary>What price does the overview show?</summary><p>The price shows the latest verified observation on the named feed, or the last completed SIP session if no current price is available. A current move compares the displayed trade with the previous regular close from the same feed. Indicative prices have no 1-day return.</p></details>{quote&&<details><summary>How did {symbol} change in its last session?</summary><p>{displayPrice(quote.price)} USD at the close on {quote.date}{quote.changePercent!=null?", "+signedValue(quote.changePercent,"%")+" from the previous close":""}.</p></details>}</section>
 </div>
 <div className="stock-lower-side">
 {earnings&&<section className="radar-overview-section"><h2>Upcoming earnings</h2><UpcomingEarnings symbol={symbol}/></section>}
 {!!profile.length&&<section className="radar-overview-section"><h2>Company info</h2><SymbolFacts facts={profile}/>{identity.cik&&<a href={"https://www.sec.gov/edgar/browse/?CIK="+identity.cik} target="_blank" rel="noreferrer">SEC filings and company record ↗</a>}</section>}
 </div>
 </div>
 </article>;
}

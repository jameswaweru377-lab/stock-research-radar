"use client";
import Link from "next/link";
import {QualityRankCard} from "./quality-rank";
import type {QualityRank} from "../lib/market/listing-snapshot.server";
import { useEffect,useRef,useState } from "react";
import { CompanyLogo } from "./company-logo";
import { useDisplayQuotes } from "./use-display-quotes";
import { FairValueEstimate } from "./fair-value-estimate";
import { LunaStockNotes } from "./luna-stock-notes";
import { useSymbolResearch,displayPrice,signedValue,movement,symbolIdentity,symbolFacts,SymbolFacts,periodReturn,periodSeries,compactNumber,UpcomingEarnings } from "./symbol-research";
import {useExtendedHours} from "./use-extended-hours";
import {useLiveIntraday} from "./use-live-intraday";
import {PaperPicksCard} from "./paper-picks-card";
import {stockBarSession} from "../lib/market/stock-chart-session";
import {ExtendedHoursLabel} from "./extended-hours-label";
import {mergeHistoryBars} from "../lib/market/chart-history-page";
import {TradeHeader,KeyNumbers,SafetyExit,RiskChecks,MoreDetail} from "./copilot/overview-copilot";
import {useCopilotReading} from "./copilot/trade-check";
import {companyName} from "../lib/market/company-name";
import {formatTrend,factProvenance} from "../lib/facts/format";
import { OverviewAreaChart } from "./overview-area-chart";
import { rsi,ema,type ChartRange } from "../lib/market/chart-tools";
import { marketSessionState } from "../lib/studio/market-session";
import { officialCalendar } from "../lib/calendar/earnings";
import type { ChartBar } from "../lib/market/chart-intervals";
import type { DisplayQuote } from "../lib/market/display-quote";
import type { SnapshotSymbolRow } from "../lib/market/listing-snapshot";
import type { MarketListing } from "../lib/market/listing-browser";
import type { NewsItem } from "../lib/studio/types";
import type { SecFinancialFact } from "../lib/sec/types";

export const overviewRanges:readonly [ChartRange,string][]=[["1D","1 day"],["5D","5 days"],["1M","1 month"],["3M","3 months"],["6M","6 months"],["YTD","Year to date"],["1Y","1 year"],["5Y","5 years"],["All","All covered"]];
type History=Record<string,SecFinancialFact[]>;
export function financialSeries(history:History,quarterly:boolean){
 const duration=(f:SecFinancialFact)=>f.start?(Date.parse(f.end)-Date.parse(f.start))/86400000:-1;
 const values=new Map<string,{date:string;revenue?:number;netIncome?:number}>();
 for(const metric of ["revenue","netIncome"] as const)for(const f of history[metric]??[]){
  if(f.unit!=="USD"||!Number.isFinite(f.value)||!(quarterly?duration(f)>=70&&duration(f)<=110:f.fiscalPeriod==="FY"&&duration(f)>=330&&duration(f)<=380))continue;
  const row=values.get(f.end)??{date:f.end};if(row[metric]===undefined)row[metric]=f.value;values.set(f.end,row);
 }
 return [...values.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-6);
}
export function seasonalSeries(bars:ChartBar[]){
 const groups=new Map<string,ChartBar[]>();
 for(const b of bars)if(b.close>0&&Number.isFinite(b.close)){const year=b.timestamp.slice(0,4);const records=groups.get(year)??[];records.push(b);groups.set(year,records);}
 return [...groups].sort(([a],[b])=>a.localeCompare(b)).slice(-3).flatMap(([year,list])=>list.length>=2&&list[0].timestamp.slice(5,7)==="01"&&Number(list[0].timestamp.slice(8,10))<=7?[{year,points:list.map(b=>({day:(Date.parse("2000-"+b.timestamp.slice(5,10))-Date.parse("2000-01-01"))/86400000,change:(b.close/list[0].close-1)*100}))}]:[]);
}
function FinancialBars({history}:{history:History}){
 const [quarterly,setQuarterly]=useState(false),rows=financialSeries(history,quarterly),max=Math.max(1,...rows.flatMap(r=>[Math.abs(r.revenue??0),Math.abs(r.netIncome??0)]));
 return <section id="financials" className="radar-overview-section"><div className="radar-overview-section-title"><h2>Financials</h2><div role="group" aria-label="Reporting frequency"><button aria-pressed={!quarterly} onClick={()=>setQuarterly(false)}>Annual</button><button aria-pressed={quarterly} onClick={()=>setQuarterly(true)}>Quarterly</button></div></div>
 {rows.length?<><div className="radar-financial-bars">{rows.map(row=><div key={row.date}><small>{row.date}</small>{(["revenue","netIncome"] as const).map(key=>row[key]===undefined?null:<div key={key} className="radar-financial-row"><span>{key==="netIncome"?"Net income":"Revenue"}</span><div className="radar-financial-track"><i data-metric={key} data-move={movement(row[key])} style={{width:Math.abs(row[key]!)/max*100+"%"}}/></div><strong>{compactNumber(row[key]!)} USD</strong></div>)}</div>)}</div><p className="muted">Reported SEC EDGAR periods. Negative income is labelled as a loss; no estimates.</p></>:<p className="muted">No comparable reported periods.</p>}</section>;
}
function Seasonals({bars}:{bars:ChartBar[]}){
 const series=seasonalSeries(bars),values=series.flatMap(s=>s.points.map(p=>p.change)),min=Math.min(0,...values),max=Math.max(1,...values),h=200,y=(v:number)=>h-16-(v-min)/(max-min)*(h-32);
 if(!series.length)return null;
 return <section id="seasonals" className="radar-overview-section"><h2>Seasonals</h2><svg className="radar-seasonal-chart" viewBox="0 0 700 220" role="img" aria-label="Returns from each year's first observed trading session"><line x1="36" x2="688" y1={y(0)} y2={y(0)} stroke="var(--line)" strokeDasharray="4 4"/>{series.map((s,i)=><polyline key={s.year} stroke={["var(--sub)","var(--accent)","var(--green)"][i]} strokeWidth="2" fill="none" points={s.points.map(p=>36+p.day/365*652+","+y(p.change)).join(" ")}/>)}{["Jan","Apr","Jul","Oct","Dec"].map((v,i)=><text key={v} x={36+i*163} y="214" fontSize="12" fill="var(--sub)" textAnchor={i===4?"end":"start"}>{v}</text>)}<text x="2" y="15" fontSize="12" fill="var(--sub)">{max.toFixed(0)}%</text><text x="2" y={h-8} fontSize="12" fill="var(--sub)">{min.toFixed(0)}%</text></svg><div className="radar-seasonal-legend">{series.map((s,i)=><span key={s.year} style={{color:["var(--sub)","var(--accent)","var(--green)"][i]}}>{s.year}</span>)}</div><p className="muted">Split-adjusted daily closes, normalized to the first observed trading session of each year. Historical context only.</p></section>;
}
function useOverviewNews(symbol:string){
 const [state,setState]=useState<{symbol:string;items:NewsItem[]}|null>(null);
 useEffect(()=>{const c=new AbortController();void fetch("/api/market/symbol-news?symbol="+encodeURIComponent(symbol),{signal:c.signal,cache:"no-store"}).then(r=>r.ok?r.json():null).then(d=>{if(d?.status==="ok"&&!c.signal.aborted)setState({symbol,items:d.items});}).catch(()=>{});return()=>c.abort();},[symbol]);
 return state?.symbol===symbol?state.items:[];
}
type PeerData={peers:MarketListing[];session:string};
function SymbolPeers({data}:{data?:PeerData}){
 const scroll=useRef<HTMLDivElement>(null);
 if(!data?.peers.length)return null;
 return <section className="radar-overview-section" aria-label="Peers for comparison"><div className="radar-overview-section-title"><h2>Peers for comparison</h2><div><button aria-label="Previous peers" onClick={()=>scroll.current?.scrollBy({left:-400,behavior:"smooth"})}>‹</button><button aria-label="Next peers" onClick={()=>scroll.current?.scrollBy({left:400,behavior:"smooth"})}>›</button></div></div><p className="muted">Same sector · completed SIP session {data.session} · ranked by volume</p><div ref={scroll} className="radar-peer-cards">{data.peers.map(p=><Link key={p.symbol} href={"/stocks/"+encodeURIComponent(p.symbol)} prefetch={false}><div><CompanyLogo symbol={p.symbol} size={32}/><strong>{p.symbol}</strong></div><small className="muted">{companyName(p.name)}</small><strong>{displayPrice(p.session?.close)} USD</strong><span data-move={movement(p.session?.change)}>{signedValue(p.session?.change,"%")}</span></Link>)}</div></section>;
}
export function SymbolOverview({symbol,initialQuote,listing,peerData,quality}:{symbol:string;initialQuote?:DisplayQuote|null;listing?:SnapshotSymbolRow;peerData?:PeerData;quality?:QualityRank|null}){
 const updated=useDisplayQuotes([symbol],initialQuote)[symbol],quote=updated??initialQuote,research=useSymbolResearch(symbol,true,quote?.date),news=useOverviewNews(symbol),identity=symbolIdentity(symbol,research?.sec,listing),name=companyName(identity.name);
 const copilot=useCopilotReading(symbol,true),reading=copilot.reading;
 const [range,setRange]=useState<ChartRange>("1D"),[mini,setMini]=useState(false),[intraday,setIntraday]=useState<{symbol:string;session:string;bars:ChartBar[];source:string|null}|null>(null);
 const session=quote?.date??null;
 const extended=useExtendedHours(symbol,session);
 const live=useLiveIntraday(symbol,session),liveLast=live?.bars.at(-1)??null;
 const trade=reading?.live??null,livePrice=liveLast?trade?.price??liveLast.close:null,priceAt=trade?.asOf??liveLast?.timestamp??null,liveChange=livePrice!==null&&quote?livePrice-quote.price:null,livePct=liveChange!==null&&quote&&quote.price>0?100*liveChange/quote.price:null;
 const liveState=liveLast?stockBarSession(liveLast.timestamp):null,liveFresh=liveLast&&live?live.fetchedAt-Date.parse(liveLast.timestamp)<180000:false;
 const liveLabel=!live?null:liveState==="regular"&&(trade||live.feed.includes("iex")&&liveFresh)?"Live":liveState==="regular"?"Delayed":liveState==="pre-market"?"Pre-market · delayed 15 min":liveState==="after-hours"?"After hours · delayed 15 min":"Overnight · delayed";
 const header=useRef<HTMLElement>(null);
 useEffect(()=>{if(!header.current)return;const io=new IntersectionObserver(([entry])=>setMini(!entry.isIntersecting),{threshold:0});io.observe(header.current);return()=>io.disconnect();},[]);
 useEffect(()=>{if(!session)return;const c=new AbortController();void fetch("/api/market/overview-history?"+new URLSearchParams({symbol,kind:"intraday",session}),{signal:c.signal,cache:"no-store"}).then(r=>r.ok?r.json():null).then(d=>{if(!c.signal.aborted)setIntraday({symbol,session,bars:d?.status==="ok"&&d.session===session?d.bars:[],source:d?.source??null});}).catch(()=>{if(!c.signal.aborted)setIntraday({symbol,session,bars:[],source:null});});return()=>c.abort();},[symbol,session]);
 const daily=research?.bars??[],series=range==="1D"?(live?live.bars:intraday?.symbol===symbol&&intraday.session===session?mergeHistoryBars(extended?.bars??[],intraday.bars):[]):periodSeries(daily,range);
 const prev=quote?.change!=null?quote.price-quote.change:null,performance=(r:ChartRange)=>r==="1D"?(live?livePct:quote?.changePercent??null):periodReturn(daily,r);
 const facts=symbolFacts(research?.sec,quote),profile=[...(identity.sector?[{label:"Sector",value:identity.sector}]:[]),...(identity.industry?[{label:"Industry",value:identity.industry}]:[]),...(identity.cik?[{label:"SEC CIK",value:identity.cik}]:[])];
 const financial=!!research?.sec&&(financialSeries(research.sec.history,false).length>0||financialSeries(research.sec.history,true).length>0);
 const seasonal=seasonalSeries(daily).length>0,earnings=officialCalendar(new Date()).some(r=>r.symbol===symbol&&r.kind.toLowerCase().includes("earnings"));
 const close=daily.map(b=>b.close),rsiValue=rsi(close).at(-1),emaValue=ema(close,20).at(-1);
 const state=marketSessionState(new Date()),status=state==="closed"?"Market closed":state==="regular"?"Delayed":state==="pre-market"?"Pre-market":state==="after-hours"?"After-hours":"Night session";
 return <article className="radar-symbol-overview" id="overview">
 <nav className="radar-overview-breadcrumb" aria-label="Breadcrumb"><Link href="/market-analysis">Markets</Link><span>›</span><span>USA</span><span>›</span><Link href="/market-analysis">Stocks</Link>{identity.sector&&<><span>›</span><Link href={"/market-analysis?q="+encodeURIComponent(identity.sector)}>{identity.sector}</Link></>}{identity.industry&&<><span>›</span><Link href={"/market-analysis?q="+encodeURIComponent(identity.industry)}>{identity.industry}</Link></>}<span>›</span><strong>{symbol}</strong></nav>
 <header className="radar-overview-identity" ref={header}><CompanyLogo symbol={symbol} size={150}/><div><h1>{name}</h1><div className="radar-overview-status"><strong>{symbol}</strong>{identity.exchange&&<span>· {identity.exchange}</span>}<span className="radar-status-chip" data-live={liveLabel==="Live"||undefined}>{liveLabel??status}</span></div>{live&&livePrice!==null?<><div className="radar-overview-price"><strong>{displayPrice(livePrice)}</strong><span>USD</span><span data-move={movement(liveChange)}>{signedValue(liveChange)} ({signedValue(livePct,"%")})</span></div><p className="muted">As of {new Date(priceAt!).toLocaleTimeString("en-KE",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit",second:trade?"2-digit":undefined})} EAT{trade?" · IEX, one exchange":""} · vs previous close {quote?displayPrice(quote.price):"—"}</p></>:<><div className="radar-overview-price"><strong>{quote?displayPrice(quote.price):"Unavailable"}</strong><span>USD</span>{quote&&<span data-move={movement(quote.change)}>{signedValue(quote.change)} ({signedValue(quote.changePercent,"%")})</span>}</div><p className="muted">{quote?"At close on "+quote.date:"No completed quote available."}</p><ExtendedHoursLabel reading={extended} close={quote?.price} overview/></>}</div></header>
 <div className="radar-overview-sticky"><div className="radar-overview-mini" hidden={!mini}><CompanyLogo symbol={symbol} size={18}/><strong>{symbol}</strong>{live&&livePrice!==null?<><b>{displayPrice(livePrice)} USD</b><span data-move={movement(liveChange)}>{signedValue(livePct,"%")}</span></>:quote&&<><b>{displayPrice(quote.price)} USD</b><span data-move={movement(quote.change)}>{signedValue(quote.changePercent,"%")}</span></>}</div><nav aria-label="Symbol sections" className="radar-overview-tabs"><a href="#overview">Overview</a>{financial&&<a href="#financials">Financials</a>}{news.length>0&&<a href="#news">News</a>}{(rsiValue!=null||emaValue!=null)&&<a href="#technicals">Technicals</a>}{seasonal&&<a href="#seasonals">Seasonals</a>}</nav></div>
 <section className="radar-overview-section" id="stock-copilot"><TradeHeader symbol={symbol} state={copilot}/>{reading&&<KeyNumbers reading={reading}/>}</section>
 <PaperPicksCard symbol={symbol} price={live&&livePrice!==null?livePrice:quote?.price??null} live={Boolean(live&&livePrice!==null)}/>
 <div className="radar-trade-row" data-single={!reading||undefined}>
 <section className="radar-overview-price-card"><OverviewAreaChart symbol={symbol} bars={series} extendedHours={range==="1D"} source={range==="1D"?(live?live.source:(intraday?.source??"Price history")+(extended?.bars.length?" · extended hours (15-min delayed)":"")):research?.source} previousClose={range==="1D"?(live?quote?.price??null:prev):null} previousCloseDate={range==="1D"?(live?daily.at(-1)?.timestamp:daily.filter(b=>b.timestamp.slice(0,10)<(session??"")).at(-1)?.timestamp):null} change={performance(range)} fullHref={"/chart/"+encodeURIComponent(symbol)} loading={range==="1D"?!live&&Boolean(session)&&(intraday?.symbol!==symbol||intraday?.session!==session):!research?.historyLoaded}/><div className="radar-overview-ranges" role="group" aria-label="Chart period">{overviewRanges.map(([r,label])=><button key={r} aria-pressed={r===range} onClick={()=>setRange(r)}><span>{label}</span><strong data-move={movement(performance(r))} title={performance(r)==null?"Insufficient verified history":undefined}>{signedValue(performance(r),"%")}</strong></button>)}</div></section>
 {reading&&<SafetyExit key={symbol} reading={reading}/>}
 </div>
 <div className="radar-trade-columns">
 {quality&&<QualityRankCard data={quality}/>}
 {(rsiValue!=null||emaValue!=null||reading?.trend)&&<section id="technicals" className="radar-overview-section"><h2>Trend and indicators</h2><dl className="radar-trend-rows">{reading?.trend&&<><div title={factProvenance(reading.trend.ma50)}><dt>50-day</dt><dd>{formatTrend(reading.trend.ma50,50)}</dd></div><div title={factProvenance(reading.trend.ma200)}><dt>200-day</dt><dd>{formatTrend(reading.trend.ma200,200)}</dd></div></>}{rsiValue!=null&&<div><dt>Daily RSI (14)</dt><dd>{rsiValue.toFixed(2)}</dd></div>}{emaValue!=null&&<div><dt>Daily EMA (20)</dt><dd>{displayPrice(emaValue)} USD</dd></div>}</dl><p className="muted">Completed days only. Describes the past.</p></section>}
 {reading&&<RiskChecks reading={reading}/>}
 </div>
 {reading&&<section className="radar-overview-section"><h2>More detail</h2><MoreDetail reading={reading}/></section>}
 <SymbolPeers data={peerData}/>
 {!!facts.length&&<section className="radar-overview-section" id="key-stats"><h2>Key stats</h2><SymbolFacts facts={facts}/><p className="muted">SEC reported periods; estimated market cap and P/E use the completed SIP price. Reported per-share figures are not independently split-adjusted.</p></section>}
 {research?.sec&&research.sec.identity?.entityType==="operating"&&!research.sec.identity.sic.startsWith("6")&&<FairValueEstimate history={research.sec.history} price={quote?.price??null} asOf={quote?.date??research.sec.retrievedAt.slice(0,10)}/>}
 <LunaStockNotes symbol={symbol}/>
 {earnings&&<section className="radar-overview-section"><h2>Upcoming earnings</h2><UpcomingEarnings symbol={symbol}/></section>}
 {!!profile.length&&<section className="radar-overview-section"><h2>Company info</h2><SymbolFacts facts={profile}/>{identity.cik&&<a href={"https://www.sec.gov/edgar/browse/?CIK="+identity.cik} target="_blank" rel="noreferrer">SEC filings and company record ↗</a>}</section>}
 {financial&&<FinancialBars history={research!.sec!.history}/>}
 {!!news.length&&<section id="news" className="radar-overview-section"><h2>Latest developments</h2><div className="radar-overview-news">{news.map(n=><article key={n.id}><small className="muted">{n.source} · {new Date(n.publishedAt).toLocaleDateString("en-KE",{timeZone:"Africa/Nairobi"})}{n.unconfirmedSymbols?.includes(symbol)?" · Association unconfirmed":""}</small>{n.url?<a href={n.url} target="_blank" rel="noreferrer">{n.headline}</a>:<strong>{n.headline}</strong>}{n.material&&<small>Review flagged</small>}</article>)}</div></section>}
 <Seasonals bars={daily}/>
 <section className="radar-overview-section"><h2>Frequently asked questions</h2><details><summary>What is {symbol}?</summary><p>{name}{identity.exchange?" is listed on "+identity.exchange:"."}{identity.sector?" Sector: "+identity.sector+".":""}</p></details><details><summary>What price does the overview show?</summary><p>While the market is open: in the regular session, the latest IEX trade (one exchange) when we have a current one, otherwise the latest one-minute price; pre-market, after hours and overnight use 15-minute delayed prices. Compared with the previous regular close. When closed: the last regular-session close.</p></details>{quote&&<details><summary>How did {symbol} change in its last session?</summary><p>{displayPrice(quote.price)} USD at the close on {quote.date}{quote.changePercent!=null?", "+signedValue(quote.changePercent,"%")+" from the previous close":""}.</p></details>}</section>
 </article>;
}

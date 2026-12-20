"use client";
import { useCurrency } from "./currency";
import { lifecycleSummary } from "@/lib/sec/lifecycle-phase";

import Link from "next/link";
import { CompanyLogo } from "./company-logo";
import { useSyncExternalStore, type ReactNode, type KeyboardEvent } from "react";
import type { CompanyResearch, StudioSnapshot } from "@/lib/studio/types";
import { companyResearchSummary, companyTabs, companyTabFromHash, safeCompanyForDetails, type CompanyTab } from "@/lib/studio/stock-detail";
import { useQuoteReadings } from "./use-session-quotes";
import {AlpacaHistoricalResearch} from "./alpaca-historical-research";
import {AlpacaCorporateActions} from "./alpaca-corporate-actions";
import {SecOwnerResearch} from "./sec-owner-research";
import {MarketSnapshotView} from "./market-snapshot-view";
import type { SessionQuote } from "../lib/market/session-quote";
import { chartReturn, deltaFromReturn } from "@/lib/studio/stock-chart";
import { percent } from "@/lib/data/format";
import { WatchlistButton } from "./watchlist-button";
import { useStockPerformance, StockTechnicals, type StockPerformanceReading } from "./stock-performance";
import { StockPriceChart } from "./stock-price-chart";
import { useStudioEvidence } from "./use-studio-evidence";
import { CompanyInsightView } from "./stock-insight";
import { AnalystInsights } from "./analyst-insights";
import { CompanyAnalyst } from "./company-analyst";
import { SectorContextView } from "./sector-context";
import { deriveSectorContext } from "@/lib/studio/sector";
import styles from "./stock-detail.module.css";

type Profile={symbol:string;name:string;sector:string;industry:string;question:string;risk:string};
type FinancialPreview={label:string;value:string;date:string|null;amount?:number|null;unit?:string|null};
type StudioReading=ReturnType<typeof useStudioEvidence>;
const timeFormat=new Intl.DateTimeFormat("en-KE",{timeZone:"Africa/Nairobi",dateStyle:"medium",timeStyle:"short"});

const positive=(n:number)=>n>0?"+":"";
const evidenceTime=(stamp:string|null|undefined)=>stamp&&Number.isFinite(Date.parse(stamp))?timeFormat.format(new Date(stamp))+" EAT":"Unavailable";

function subscribeTabs(fn:()=>void){
  window.addEventListener("hashchange",fn);window.addEventListener("popstate",fn);window.addEventListener("radar-company-tab",fn);
  return ()=>{window.removeEventListener("hashchange",fn);window.removeEventListener("popstate",fn);window.removeEventListener("radar-company-tab",fn);};
}
const getTab=()=>companyTabFromHash(window.location.hash);
const serverTab=():CompanyTab=>"overview";
function changeTab(tab:CompanyTab){
  window.history.replaceState(window.history.state,"",window.location.pathname+window.location.search+(tab==="overview"?"":"#"+tab));
  window.dispatchEvent(new Event("radar-company-tab"));
}
const tone=(value:string)=>value==="Strong"||value==="Healthy"||value==="Evidence assessed"?"positive":value==="Under review"||value==="Check needed"||value==="Weak"?"warning":undefined;

export function StockIdentity({stock,reading,summary,quote}:{stock:Profile;reading:StockPerformanceReading;summary:ReturnType<typeof companyResearchSummary> & {loading?:boolean};quote?:SessionQuote}){
  const {format,currency}=useCurrency();
  const usd=(value:number|null)=>value===null?"Unavailable":format(value);
  const p=reading.evidence;
  const close=p?.status!=="unavailable"&&p?.latestClose!=null&&Number.isFinite(p.latestClose)&&p.latestClose>0?p.latestClose:null;
  const change=chartReturn(p,"1d");
  const delta=deltaFromReturn(close,change);
  return <>
    <div className={styles.breadcrumb}><Link href="/screener">Research</Link><span aria-hidden="true">/</span><Link href={`/screener?q=${encodeURIComponent(stock.sector)}`}>{stock.sector}</Link><span aria-hidden="true">/</span><span>{stock.symbol}</span></div>
    <header className={styles.identity}>
      <div className={styles.company}>
        <CompanyLogo symbol={stock.symbol} size={54}/>
        <div><h1>{stock.name}</h1><p className="muted">{stock.symbol} · {stock.industry}</p></div>
      </div>
      <div className={styles.quote}>
        <div className={styles.quoteLine}><strong>{quote?usd(quote.price):"Unavailable"}{quote&&<small> {currency}</small>}</strong>
          {quote&&quote.previousClose!==null&&quote.changePercent!==null&&<span className={styles.change} data-direction={quote.changePercent>0?"up":quote.changePercent<0?"down":undefined}>{positive(quote.price-quote.previousClose)}{usd(quote.price-quote.previousClose)} ({positive(quote.changePercent)}{percent(quote.changePercent)})</span>}</div>
        <p className="muted text-xs">{quote?<>
          {quote.status==="current"?"Current":"Last available"} {quote.session==="pre-market"?"pre-market":quote.session==="regular"?"regular-session":quote.session==="after-hours"?"after-hours":quote.session==="overnight"?"overnight":"market"} price · {quote.priceKind==="indicative-midpoint"?"indicative bid/ask midpoint":quote.feed==="delayed_sip"?"15-min delayed trade":quote.feed==="iex"?"live trade":"last known trade"} · {evidenceTime(quote.asOf)}{quote.status==="stale"?" · Stale":""}
        </>: "No verified price observation is currently available"}</p>
        <p className="muted text-xs">Last completed session: {reading.status==="loading"?"Checking…":usd(close)}{delta!==null&&change!==null&&<> · {positive(change)}{percent(change)}</>}</p>
        <p className="muted text-xs">{close!==null?<>Completed close · {p?.asOf} · {p?.source}{p?.status==="stale"?" · Stale":p?.status==="partial"?" · Partial":""}</>:reading.status==="loading"?"Retrieving validated daily observations":"Completed price unavailable"}</p>
        {close!==null&&p?.retrievedAt&&<p className="muted text-xs">Retrieved {evidenceTime(p.retrievedAt)}</p>}
      </div>
      <div className={styles.headerActions}><WatchlistButton symbol={stock.symbol}/><Link className="control" href={"/portfolio?symbol="+encodeURIComponent(stock.symbol)}>Paper trade</Link><span className="studio-chip" data-tone={tone(summary.status)}>{summary.loading?"Checking evidence":summary.status}</span></div>
    </header>
  </>;
}

export function ResearchSnapshot({summary,onReview}:{summary:ReturnType<typeof companyResearchSummary> & {loading?:boolean};onReview?:()=>void}){
  return <section className={styles.snapshot} aria-labelledby="company-summary-heading">
    <h2 id="company-summary-heading">Research snapshot</h2>
    <dl>
      <div><dt>Financial health</dt><dd data-tone={tone(summary.financialHealth)}>{summary.financialHealth}</dd></div>
      <div><dt>Valuation</dt><dd>{summary.valuation}</dd></div>
      <div><dt>Recent developments</dt><dd data-tone={tone(summary.developments)}>{summary.developments}</dd></div>
      <div><dt>Research priority</dt><dd className={styles.priority}>{summary.loading?"Checking…":summary.priority===null?"Not scored":summary.priority+"/100"}</dd></div>
    </dl>
    {summary.status==="Under review"&&<div className={styles.materialNotice}><strong>Material development under review.</strong> Ranking paused pending verification. <button type="button" onClick={onReview}>Review evidence →</button></div>}
  </section>;
}

function LatestCompanyDevelopments({symbol,snapshot,loading,compact,onMore}:{symbol:string;snapshot:StudioSnapshot|null;loading:boolean;compact?:boolean;onMore?:()=>void}){
  const news=snapshot?.news;
  const items=(news?.items??[]).filter(item=>item.symbols.includes(symbol));
  const shown=compact?items.slice(0,3):items;
  return <section className={compact?styles.overviewSection:`panel ${styles.articleSection}`} aria-label="Latest developments">
    <div className={styles.sectionHeading}><h2>Latest developments</h2>{compact&&<button type="button" onClick={onMore} className="studio-link">See all news →</button>}</div>
    {loading?<p className="muted text-sm" role="status">Checking company developments…</p>:shown.length?
      <ul className={styles.newsList}>{shown.map(item=><li key={item.id}>
        <div className={styles.newsMeta}><span>{item.source} · {evidenceTime(item.publishedAt)}</span>{item.material&&<span className="studio-chip" data-tone="warning">Review</span>}{item.unconfirmedSymbols?.includes(symbol)&&<span className="studio-chip" data-tone="warning">Association unconfirmed</span>}</div>
        {item.url&&/^https:\/\//i.test(item.url)?<a href={item.url} target="_blank" rel="noopener noreferrer">{item.headline}</a>:<strong>{item.headline}</strong>}
        {!compact&&item.summary&&<p className="muted text-sm">{item.summary}</p>}
      </li>)}</ul>:<p className="muted text-sm">{news?.status==="ok"?"No matching recent headlines in the covered feed.":"Company news evidence unavailable."}</p>}
    {news&&<p className="studio-meta">{news.source} · Checked {evidenceTime(news.retrievedAt)}{news.status!=="ok"?" · Coverage incomplete":""}</p>}
    {!compact&&<><p className="muted text-xs">Provider coverage is bounded. Headlines may need verification; no price impact is inferred. {news?.reason??""}</p><Link href="/developments" className="studio-link">All developments and monitoring controls →</Link></>}
  </section>;
}

function KeyFinancials({reported,company,onMore}:{reported:FinancialPreview[];company:CompanyResearch|undefined;onMore:()=>void}){
  const {format}=useCurrency();
  const f=company?.fundamentals;
  const values=[
    ...reported.map(item=>({...item,value:item.amount!=null&&item.unit==="USD"?format(item.amount):item.value})),
    {label:"Free cash flow",value:f?.freeCashFlow!=null&&Number.isFinite(f.freeCashFlow)?format(f.freeCashFlow):"Unavailable",date:f?.asOf??null},
    {label:"P/E",value:f?.pe!=null&&Number.isFinite(f.pe)?f.pe.toFixed(2)+"x":"Unavailable",date:f?.asOf??null},
  ];
  return <section className={styles.overviewSection}><div className={styles.sectionHeading}><h2>Key financials</h2><button onClick={onMore} type="button" className="studio-link">View financials →</button></div>
    <dl className={styles.financialPreview}>{values.map(metric=><div key={metric.label}><dt>{metric.label}</dt><dd>{metric.value}</dd>{metric.date&&<small>{metric.date}</small>}</div>)}</dl>
    <p className="studio-meta">Annual reported data and dated valuation evidence · SEC EDGAR.</p>
  </section>;
}

function ValuationPanel({company,reading}:{company:CompanyResearch|null;reading:StudioReading}){
  const f=company?.fundamentals;
  const median = company?.peerValuation?.medianPe;
  const pe = f?.pe;
  const industryComparison = company?.peerValuation?.basis==="industry" && median!=null && pe!=null;
  const assessment = industryComparison ? pe<median?"Below peer median":pe>median?"Above peer median":"At peer median"
    : company?.peerValuation && pe!=null ? "Limited peer data" : f?.valuation??"Unassessed";
  const biotech = f?.biotechValuation;
  const verifiedPeers = company?.verifiedPeerEvidence;
  return <section id="valuation" className={`panel ${styles.articleSection}`}>
    <div className={styles.sectionHeading}><h2>Valuation and financial health</h2><span className="studio-chip">{f?.status??"Unavailable"}</span></div>
    <dl className="studio-stat-grid">
      <div><dt>Valuation assessment</dt><dd>{assessment}</dd></div>
      <div><dt>Lifecycle phase</dt><dd>{f?.lifecycle?lifecycleSummary(f.lifecycle):"Unavailable"}</dd>{f?.lifecycle&&<small>{f.lifecycle.reason}{f.lifecycle.flags.length?" "+f.lifecycle.flags.join(" "):""}{f.lifecycle.fiscalYearEnds.length?" Fiscal years ending "+f.lifecycle.fiscalYearEnds.slice(0,4).reverse().join(", ")+", SEC annual reports.":""} Display only; the research priority does not use it yet.</small>}</div>
      <div><dt>Annual P/E</dt><dd>{f?.pe!=null&&Number.isFinite(f.pe)?f.pe.toFixed(2)+"x":"Unavailable"}</dd></div>
      <div><dt>Industry peer median P/E</dt><dd>{company?.peerValuation?.medianPe!=null?company.peerValuation.medianPe.toFixed(2)+"x":"Unavailable"}</dd><small>{company?.peerValuation?.sampleCount??0} comparable tracked peers</small></div>
      <div><dt>Price to book</dt><dd>{f?.priceToBook?f.priceToBook.multiple.toFixed(2)+"x":"Unavailable"}</dd>{f?.priceToBook&&<small>Equity {f.priceToBook.equityAsOf} · Shares {f.priceToBook.sharesAsOf}</small>}</div>
      <div><dt>Forward P/E</dt><dd>Unavailable</dd></div>
      <div><dt>Historical P/E</dt><dd>Unavailable</dd></div>
      <div><dt>Annual revenue growth</dt><dd>{percent(f?.revenueGrowth??null)}</dd></div>
      <div><dt>Annual profit growth</dt><dd>{percent(f?.profitGrowth??null)}</dd></div>
      <div><dt>Debt to assets</dt><dd>{percent(f?.debtToAssets??null)}</dd></div>
    </dl>
    {biotech&&<><h3>Biotech valuation</h3><dl className="studio-stat-grid">
      <div><dt>Cash runway</dt><dd>{biotech.cashRunwayMonths===null?"Unavailable / non-negative operating cash flow":biotech.cashRunwayMonths.toFixed(1)+" months"}</dd><small>Based on historical operating cash flow</small></div>
      <div><dt>Market cap / annual sales</dt><dd>{biotech.marketCapToAnnualRevenue===null?"Unavailable":biotech.marketCapToAnnualRevenue.toFixed(1)+"×"}</dd></div>
      <div><dt>Market cap / cash</dt><dd>{biotech.marketCapToCash===null?"Unavailable":biotech.marketCapToCash.toFixed(1)+"×"}</dd></div>
    </dl></>}
    {verifiedPeers&&<p className="studio-meta">Verified SEC / market peers: {verifiedPeers.symbols.join(", ")} · Score {verifiedPeers.beforeScore} → {verifiedPeers.afterScore} · Rank {verifiedPeers.beforeRank} → {verifiedPeers.afterRank}</p>}
    <p className="studio-meta">{f?.source??"SEC EDGAR"} · Financial period {f?.asOf??"Unavailable"} · Assessment {evidenceTime(reading.snapshot?.generatedAt)}</p>
    <p>Annual P/E is compared only with at least three matched peers in the same industry, fiscal period and price session. Sparse coverage uses a neutral valuation contribution. P/B is an approximate reported common-equity multiple. Forward and historical P/E require verified estimates or point-in-time earnings and prices.</p>
    {f&&<><h3 className="font-semibold">Evidence highlights</h3>{f.reasons.length?<ul className="list-disc space-y-2 pl-5">{f.reasons.map((reason,i)=><li key={i}>{reason}</li>)}</ul>:<p className="muted">No supported strengths in the available record.</p>}
      <h3 className="font-semibold">Limitations and risk</h3>{f.cautions.length?<ul className="list-disc space-y-2 pl-5">{f.cautions.map((reason,i)=><li key={i}>{reason}</li>)}</ul>:<p className="muted">No additional flags from the available record.</p>}</>}
  </section>;
}

export function StockDetailWorkspace({stock,reported,financials,filings,ownership,profileSource}:{stock:Profile;reported:FinancialPreview[];financials:ReactNode;filings:ReactNode;ownership:ReactNode;profileSource:string}){
  const tab=useSyncExternalStore(subscribeTabs,getTab,serverTab);
  const price=useStockPerformance(stock.symbol);
  const {quotes,snapshots:marketSnapshots}=useQuoteReadings([stock.symbol],60_000);
  const reading=useStudioEvidence();
  const snapshot=reading.snapshot;
  const rawCompany=snapshot?.companies.find(c=>c.symbol===stock.symbol);
  const company=safeCompanyForDetails(rawCompany,snapshot,reading.checkedAt);
  const summary={...companyResearchSummary(rawCompany,snapshot,reading.checkedAt),loading:reading.state==="loading"};
  const tabKey=(event:KeyboardEvent<HTMLButtonElement>,index:number)=>{
    const key=event.key;
    if(!["ArrowLeft","ArrowRight","Home","End"].includes(key))return;
    event.preventDefault();
    const next=key==="Home"?0:key==="End"?companyTabs.length-1:(index+(key==="ArrowRight"?1:-1)+companyTabs.length)%companyTabs.length;
    changeTab(companyTabs[next][0]);document.getElementById("company-tab-"+companyTabs[next][0])?.focus();
  };
  return <article className={styles.workspace}>
    <StockIdentity stock={stock} reading={price} summary={summary} quote={quotes[stock.symbol]}/>
    <nav className={styles.tabs} aria-label="Company research sections" role="tablist">{companyTabs.map(([key,label],i)=><button type="button" key={key} id={"company-tab-"+key} role="tab" aria-selected={tab===key} aria-controls={"company-panel-"+key} tabIndex={tab===key?0:-1} onClick={()=>changeTab(key)} onKeyDown={event=>tabKey(event,i)}>{label}</button>)}</nav>
    {companyTabs.map(([key])=><div key={key} role="tabpanel" hidden={tab!==key} id={"company-panel-"+key} aria-labelledby={"company-tab-"+key} className={styles.tabPanel}>
      {tab===key&&<>
      {tab==="overview"&&<>
        <StockPriceChart symbol={stock.symbol} reading={price}/>
        <ResearchSnapshot summary={summary} onReview={()=>changeTab("risks")}/>
        <div className={styles.bottomGrid}><KeyFinancials reported={reported} company={rawCompany} onMore={()=>changeTab("financials")}/><LatestCompanyDevelopments symbol={stock.symbol} snapshot={snapshot} loading={reading.state==="loading"} compact onMore={()=>changeTab("news")}/></div>
        <div className={styles.overviewFooter}><p className="studio-meta">Company profile: {profileSource}. Research priority measures available evidence, not a buy signal or expected return.</p><button type="button" onClick={()=>changeTab("risks")} className="studio-link">Full research &amp; evidence →</button></div>
      </>}
      {tab==="financials"&&<>{financials}<SecOwnerResearch symbol={stock.symbol} group="statements"/><SecOwnerResearch symbol={stock.symbol} group="annual"/></>}
      {tab==="filings"&&<>{filings}<SecOwnerResearch symbol={stock.symbol} group="manifest"/><AlpacaCorporateActions symbol={stock.symbol}/></>}
      {tab==="news"&&<LatestCompanyDevelopments symbol={stock.symbol} snapshot={snapshot} loading={reading.state==="loading"}/>}
      {tab==="technicals"&&<><StockTechnicals {...price}/><MarketSnapshotView symbol={stock.symbol} automatic={marketSnapshots[stock.symbol]??null}/><AlpacaHistoricalResearch symbol={stock.symbol}/></>}
      {tab==="valuation"&&<ValuationPanel company={company} reading={reading}/>}
      {tab==="analysts"&&<AnalystInsights symbol={stock.symbol} news={snapshot?.news} now={reading.checkedAt} loading={reading.state==="loading"}/>}
      {tab==="risks"&&<>
        <section id="risks" className={`panel ${styles.articleSection}`}>
          <h2>Research and risks</h2><p>{stock.question}</p><p className="muted">{stock.risk}</p>
          <CompanyInsightView company={company} generatedAt={snapshot?.generatedAt??null} newsCheckedAt={summary.priority!==null&&snapshot?.news.status==="ok"?snapshot.news.retrievedAt:null} state={reading.state==="ready"?"done":reading.state==="loading"?"loading":"error"}/>
          {company&&snapshot&&<><SectorContextView context={deriveSectorContext(company,snapshot.companies)}/><CompanyAnalyst company={company} market={snapshot.market} news={snapshot.news}/></>}
        </section>
        <SecOwnerResearch symbol={stock.symbol} group="annual"/>
        {ownership}<SecOwnerResearch symbol={stock.symbol} group="insiders"/>
      </>}
      </>}
    </div>)}
  </article>;
}

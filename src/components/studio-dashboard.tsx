"use client";

import {OverviewReference} from "./overview-reference";
import type {RisingMember} from "../lib/market/rising-session-moves";
import type {MarketBreadth} from "@/lib/market/listing-snapshot";
import {InvestmentOverview} from "./investment-overview";
import {useSessionQuoteReading} from "./use-session-quotes";
import {usePaperMarket,usePaperQuoteSymbols,type PaperMarketReading} from "./use-paper-session";
import type {SessionQuote} from "../lib/market/session-quote";
import {useNewsMonitor} from "./news-monitor";
import {useIntradayRisk} from "./intraday-risk-monitor";
import {STUDIO_REFRESH_MS,studioRefreshDue,expireStudioRankings} from "../lib/studio/refresh-policy";
import {applyIntradayRisk} from "../lib/studio/intraday-risk";
import {applyNewsMonitor} from "../lib/studio/news-monitor";
import {observeResearchSnapshot} from "../lib/studio/research-alerts";
import {useEffect,useMemo,useRef,useState} from "react";
import type {StudioSnapshot} from "../lib/studio/types";
import type {MarketListing} from "../lib/market/listing-browser";
import styles from "./studio-dashboard.module.css";
import {MarketCard} from "./studio-dashboard-market";
import {sortResearchEvidence,Shortlist,NeedsAttention,ScoreComparison,TopRankedCard,type TopRanked} from "./studio-dashboard-research";
import {usePaperSummary,PortfolioCard,PaperFigure,type PaperSummary} from "./studio-dashboard-portfolio";
import {isStudioSnapshot as isSnapshot} from "../lib/studio/validate-snapshot";

// Preserve existing consumers and regression-test imports.
export {chartGeometry} from "./studio-dashboard-market";
export {sortResearchEvidence,FullResearchShortlist,type TopRanked} from "./studio-dashboard-research";
export {summarizePaperPortfolio,type PaperSummary} from "./studio-dashboard-portfolio";

const AUTOMATIC_REFRESH = STUDIO_REFRESH_MS;

type DashboardViewProps = { nasdaqClose?:MarketListing["session"]; topRanked?:TopRanked[]; benchmarkClose?:MarketListing["session"]; snapshot: StudioSnapshot | null; portfolio: PaperSummary | null; portfolioStatus?: string; riskStatus?:string; sessionOpen?:boolean; quotes?:Record<string,SessionQuote>;paperMarket?:PaperMarketReading };
export function StudioDashboardView({ benchmarkClose,nasdaqClose,topRanked=[],snapshot, portfolio, portfolioStatus, riskStatus, sessionOpen=true, quotes,paperMarket }: DashboardViewProps) {
  const companies=snapshot?.companies ?? [], hasRanked=sortResearchEvidence(companies).ranked.length>0;
  return <div className={styles.dashboard} data-terminal-dashboard>
    <h1 className="sr-only">Today</h1>
    <InvestmentOverview
      paper={portfolio ? <div aria-label="Paper practice" className="radar-paper-overview"><PortfolioCard portfolio={portfolio} status={portfolioStatus} market={paperMarket}/></div> : <PaperFigure portfolio={portfolio} status={portfolioStatus} market={paperMarket}/>} 
      market={<MarketCard market={snapshot?.market ?? null} benchmarkClose={benchmarkClose} nasdaqClose={nasdaqClose}/>}
      attention={<NeedsAttention companies={companies}/>}
      ranked={<TopRankedCard rows={topRanked}/>}/>
    {hasRanked&&<div className={styles.overviewGrid}>
      <Shortlist companies={companies} quotes={quotes} sessionOpen={sessionOpen}/>
      <ScoreComparison companies={companies}/>
    </div>}
    {riskStatus && <p className={styles.source} role="status">{riskStatus}</p>}
  </div>;
}

export function StudioDashboard({benchmarkClose,nasdaqClose,dowClose,russellClose,breadth,risingMembers,risingRankedSession,strongDown,strongWindows,strongDay,strongSessions,comingUp,comingUpComplete,initialTime=0}:{comingUpComplete?:boolean;comingUp?:import("@/lib/calendar/items").CalendarItem[];strongSessions?:{daily:string|null;high:string|null};strongWindows?:import("@/lib/market/strong-but-down").StrongWindowRow[];strongDay?:ReturnType<typeof import("@/lib/market/strong-but-down").strongDay>;strongDown?:import("@/lib/market/strong-but-down").StrongButDownRow[];benchmarkClose?:MarketListing["session"];nasdaqClose?:MarketListing["session"];dowClose?:MarketListing["session"];russellClose?:MarketListing["session"];breadth?:MarketBreadth;risingMembers?:RisingMember[];risingRankedSession?:string;initialTime?:number}={}) {
  const [snapshot, setSnapshot] = useState<StudioSnapshot | null>(null);
  const [requestVersion, setRequestVersion] = useState(0);
  const lastRequested = useRef(0);
  const inFlight = useRef(false);
  const { summary: portfolio,ledger,status: portfolioStatus } = usePaperSummary();
  const paperSymbols=usePaperQuoteSymbols(ledger);
  const paperQuotes=useSessionQuoteReading(paperSymbols,60_000);
  const paperMarket=usePaperMarket(ledger,paperQuotes.quotes,paperQuotes.checkedAt);
  const monitor=useNewsMonitor();
  const risk=useIntradayRisk();
  const displayedSnapshot=useMemo(()=>snapshot?expireStudioRankings(applyIntradayRisk(applyNewsMonitor(snapshot,monitor.reading),risk.reading,new Date(risk.now),risk.holds),risk.now):null,[snapshot,monitor.reading,risk]);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      inFlight.current = true;
      lastRequested.current = Date.now();
      try {
        const response = await fetch("/api/studio", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) {
          if (!controller.signal.aborted && (response.status === 401 || response.status === 403)) setSnapshot(null);
          return;
        }
        const data: unknown = await response.json();
        if (!controller.signal.aborted && isSnapshot(data)) {
          setSnapshot(data);
          observeResearchSnapshot(data);
        }
      } catch {
        // Keep the last verified snapshot visible when a refresh fails.
      } finally {
        if (!controller.signal.aborted) inFlight.current = false;
      }
    }
    void load();
    const check=()=>{if(studioRefreshDue(Date.now(),lastRequested.current,document.visibilityState==="visible",inFlight.current))setRequestVersion(version=>version+1);};
    const refresh = window.setInterval(check, Math.min(60_000,AUTOMATIC_REFRESH));
    document.addEventListener("visibilitychange",check);
    return () => { controller.abort(); inFlight.current=false; window.clearInterval(refresh); document.removeEventListener("visibilitychange",check); };
  }, [requestVersion]);
  return <OverviewReference benchmarkClose={benchmarkClose} nasdaqClose={nasdaqClose} dowClose={dowClose} russellClose={russellClose} breadth={breadth} risingMembers={risingMembers} risingRankedSession={risingRankedSession} strongDown={strongDown} strongWindows={strongWindows} strongDay={strongDay} strongSessions={strongSessions} comingUp={comingUp} comingUpComplete={comingUpComplete} initialTime={initialTime} paperMarket={paperMarket} snapshot={displayedSnapshot} portfolio={portfolio} portfolioStatus={portfolioStatus} ledger={ledger}/>;
}


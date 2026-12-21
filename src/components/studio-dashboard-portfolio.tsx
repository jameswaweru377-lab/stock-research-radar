"use client";
import {useMemo,useState,useSyncExternalStore} from "react";
import Link from "next/link";
import {useCurrency} from "./currency";
import {WorkspaceChart} from "./workspace-chart";
import {PortfolioChartRanges,PortfolioOverviewValues,portfolioHistoryInRange,type PortfolioRange} from "./portfolio-overview-controls";
import type {PaperMarketReading} from "./use-paper-session";
import {portfolioMetrics,portfolioStorageKey,readPortfolio,type Portfolio} from "../lib/paper-portfolio";
import {pct,tone,timestamp,SectionTitle,More} from "./studio-dashboard-ui";
import styles from "./studio-dashboard.module.css";
import layout from "./overview-layout.module.css";

export type PaperSummary = { cashCents:number; history:{date:string;value:number}[]; equityCents: number; gainCents: number; returnPercent: number; symbols: string[]; updatedAt: string; riskPaused: boolean };
export function summarizePaperPortfolio(portfolio: Portfolio): PaperSummary | null {
  const first = portfolio.events[0];
  if (!first || first.kind !== "start" || first.cashCents <= 0) return null;
  const metrics = portfolioMetrics(portfolio), gainCents = metrics.equityCents - first.cashCents;
  return { cashCents:portfolio.cashCents,history:portfolio.events.map(event=>({date:event.at,value:event.equityAfterCents/100})),equityCents: metrics.equityCents, gainCents, returnPercent: gainCents / first.cashCents * 100, symbols: portfolio.positions.map(position => position.symbol), updatedAt: portfolio.events[portfolio.events.length-1].at, riskPaused: portfolio.killSwitch || portfolio.drawdownLatched };
}
const paperLoading = Symbol("loading");
const paperUnavailable = Symbol("unavailable");
type PaperStorage = string | null | typeof paperLoading | typeof paperUnavailable;
function subscribePaper(listener: () => void) {
  window.addEventListener("storage", listener); window.addEventListener("radar:paper-portfolio", listener);
  return () => { window.removeEventListener("storage", listener); window.removeEventListener("radar:paper-portfolio", listener); };
}
function paperSnapshot(): PaperStorage { try { return window.localStorage.getItem(portfolioStorageKey); } catch { return paperUnavailable; } }
const paperServerSnapshot = (): PaperStorage => paperLoading;
export function usePaperSummary() {
  const raw = useSyncExternalStore(subscribePaper, paperSnapshot, paperServerSnapshot);
  return useMemo(() => {
    if (raw === paperLoading) return { summary: null, ledger:null, status: "loading" as const };
    if (raw === paperUnavailable) return { summary: null, ledger:null, status: "unavailable" as const };
    const result = readPortfolio({ getItem: () => raw, setItem: () => {} });
    return result.status === "ready" ? { summary: summarizePaperPortfolio(result.portfolio), ledger:result.portfolio,status: "ready" as const } : { summary: null, ledger:null,status: result.status };
  }, [raw]);
}
export function PortfolioCard({ portfolio, status, market }: { portfolio: PaperSummary | null; status?: string;market?:PaperMarketReading }) {
  const { format: formatMoney } = useCurrency();
  const price = (value: number | null) => value === null ? "Unavailable" : formatMoney(value);
  const live=market?.display;
  const hasMarket=Boolean(market);
  const equity=hasMarket?live?.equityCents??null:portfolio?.equityCents??null;
  const gain=hasMarket?live?.gainCents??null:portfolio?.gainCents??null;
  const totalReturn=hasMarket?live?.returnPercent??null:portfolio?.returnPercent??null;
  const dayGain=live?.dayChangeCents??null;
  const dayReturn=live?.dayReturnPercent??null;
  const [selectedRange, setSelectedRange] = useState<PortfolioRange | null>(null);
  const range = selectedRange ?? (hasMarket ? "1d" : "all");
  const showSession = range === "1d" && hasMarket && Boolean(market?.points.length);
  const history = portfolio?.history ?? [];
  const rangedHistory = portfolioHistoryInRange(history, range);
  const points = showSession ? market?.points ?? [] : rangedHistory.length ? rangedHistory : range === "1d" ? history : [];
  const chartLabel = showSession ? market?.value?.sessionOpen ? "Observed paper equity this US session" : "Last observed paper equity session" : "Recorded paper portfolio equity";
  if(!portfolio && (status==="empty"||status==="ready"||status==="invalid"||status==="unavailable")) return <section className={`${styles.panel} ${styles.portfolio} terminal-portfolio-card`} aria-labelledby="studio-portfolio" data-empty-card>
    <div className="terminal-portfolio-heading"><SectionTitle id="studio-portfolio" icon="layers">Paper Portfolio</SectionTitle></div>
    <div className="radar-empty-card"><p><strong>{status==="empty"||status==="ready"?"No paper portfolio yet":"Paper portfolio can’t be read on this browser"}</strong></p>
      <p className="muted">{status==="empty"||status==="ready"?"Practise buying and selling with virtual cash. No real money is used.":"This browser is blocking saved data, so practice trades can’t be kept here."}</p>
      {(status==="empty"||status==="ready")&&<Link className="action" href="/market-analysis">Start paper trading</Link>}</div>
  </section>;
  return <section className={`${styles.panel} ${styles.portfolio} terminal-portfolio-card`} aria-labelledby="studio-portfolio">
    <div className="terminal-portfolio-heading"><SectionTitle id="studio-portfolio" icon="layers">Paper Portfolio</SectionTitle></div>
    <p className={styles.description}>Virtual cash · Browser-local simulation</p>
    <PortfolioOverviewValues valueLabel={!hasMarket?"Recorded equity":live?.kind==="last-observed"?"Last observed equity":"Current equity"}
      value={equity===null?null:equity/100} totalReturn={totalReturn} profitLoss={gain===null?null:gain/100}
      formatMoney={formatMoney} formatPercent={pct}/>
    <p className={styles.description}>{market?.value?.sessionOpen ? "Today’s US session" : "Last observed US session"}: <strong data-tone={tone(dayGain)}>{dayGain!==null&&dayGain>0?"+":""}{price(dayGain===null?null:dayGain/100)} · {pct(dayReturn)}</strong>{live?.at && <small className="terminal-observation-time"> · {timestamp(live.at)}</small>}</p>
    <div className="terminal-portfolio-chart">
      <WorkspaceChart points={points} label={chartLabel} intraday={showSession && market?.value?.sessionOpen===true} format={formatMoney}
        emptyMessage={portfolio ? "Waiting for saved portfolio observations." : status === "loading" ? "Checking local ledger…" : status === "invalid" || status === "unavailable" ? "Local ledger unavailable." : "No paper portfolio yet."}/>
    </div>
    <PortfolioChartRanges label="Paper portfolio history period" range={range} onChange={setSelectedRange}/>
    <div>{portfolio && <details className={styles.detailNotes}><summary>Portfolio information & data source</summary><p className={styles.description}>Available cash: {price(portfolio.cashCents/100)}</p>{!showSession&&<p className={styles.provenance}>Recorded ledger history · Simulated marks and fills.</p>}
      {hasMarket&&<p className={styles.provenance}>{live?.kind==="last-observed"?"Last observed; not live.":market?.value?.sessionOpen?"Alpaca IEX · Quotes checked every minute while visible.":"US session closed · automatic quotes paused."} {live?.at?"Checked "+timestamp(live.at)+".":""} {market?.value?.covered??0}/{portfolio.symbols.length} current holdings covered. Daily change uses the portfolio at the preceding close (or starting cash for a new ledger).</p>}
      <p className={styles.holdings}><strong>Holdings ({portfolio.symbols.length})</strong><span>{portfolio.symbols.length ? portfolio.symbols.join(" · ") : "No positions held"}</span></p>
      <p className={styles.provenance}>{portfolio.riskPaused ? "Risk controls active · New exposure may be paused. " : ""}Last ledger update {timestamp(portfolio.updatedAt)}.</p>
      </details>}</div>
    <div className="terminal-portfolio-footer"><More href="/portfolio">Open paper portfolio</More><Link className="control" href="/market-analysis">Paper trade</Link></div>
  </section>;
}
export function PaperFigure({portfolio,status,market}:{portfolio:PaperSummary|null;status?:string;market?:PaperMarketReading}){
  const {format}=useCurrency();
  const live=market?.display,equity=market?live?.equityCents??null:portfolio?.equityCents??null,returned=market?live?.returnPercent??null:portfolio?.returnPercent??null;
  const unreadable=status==="invalid"||status==="unavailable";
  return <div className={`${layout.card} ${layout.kpi}`}><span>Paper practice</span>
    <strong>{portfolio?equity===null?"—":format(equity/100):unreadable?"Unavailable":status==="loading"?"…":"Not started"}</strong>
    {portfolio?<><span data-tone={tone(returned)}>{pct(returned)} · virtual cash</span><Link href="/portfolio">Open paper portfolio</Link></>:unreadable?<span>This browser is blocking saved data.</span>:<><span>Practise with virtual cash.</span><Link href="/market-analysis">Start paper trading</Link></>}
  </div>;
}

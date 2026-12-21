"use client";

import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import { useWatchlist, useWatchlistStatus } from "@/lib/use-watchlist";
import type { StockSummary } from "@/lib/data/types";
import { businessKind, businessKinds } from "../lib/business-color";
import { parsePriceAlerts, readAlertSnapshot, subscribeAlerts, type PriceAlert } from "../lib/market/chart-price-alerts";
import { shortCompanyName } from "../lib/market/company-name";
import type { SessionQuote } from "../lib/market/session-quote";
import { CompanyLogo } from "./company-logo";
import { useCurrency } from "./currency";
import { groupWatchMoves, watchCoverageNote, watchMoveWithClose, watchMoveWindow, type MoveQuote } from "@/lib/watch-move-coverage";
import { WatchResearchNotes } from "./watch-research-notes";
import { WatchHeat, heatScale } from "./watch-heat";
import { useCloses } from "./use-closes";
import { useDisplayQuoteReading } from "./use-display-quotes";
import { useSessionQuoteReading } from "./use-session-quotes";
import { newsLine, useWhyScan, type WhyTag } from "./use-why-scan";

const words = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const bigMove = 5;
/** Why a saved stock deserves attention today, or null when nothing we checked is new. */
export function watchReason(alert: PriceAlert | undefined, tag: WhyTag | undefined, quote: MoveQuote | undefined, format: (price: number) => string) {
  if (alert?.triggered) return `Reached the ${format(alert.level)} alert you set`;
  if (tag?.kind === "sec") return "New SEC filing: " + tag.label;
  const move = quote?.changePercent;
  if (move != null && Math.abs(move) >= bigMove) return `${move > 0 ? "Jumped" : "Fell"} ${Math.abs(move).toFixed(1)}% ${quote!.status === "current" ? "today" : "in the last session"}`;
  return null;
}


function Alerts({ alerts, quotes, names }: { alerts: PriceAlert[]; quotes: Record<string, SessionQuote>; names: (symbol: string) => string }) {
  const { format } = useCurrency();
  const away = (alert: PriceAlert) => { const price = quotes[alert.symbol]?.price; return price ? Math.abs(alert.level / price - 1) * 100 : null; };
  return <section className="d-col" aria-labelledby="watch-alerts"><h2 id="watch-alerts" className="d-h2">Your alerts</h2>
    {alerts.length ? <div className="d-scroll" tabIndex={0} role="region" aria-label="Price alerts"><table className="d-table"><thead><tr><th scope="col">Company</th><th scope="col" data-left>Tell me when</th><th scope="col">Distance</th></tr></thead>
      <tbody>{alerts.map(alert => { const distance = away(alert); return <tr key={alert.id}><th scope="row"><Link className="d-name" href={"/chart/" + encodeURIComponent(alert.symbol)}><CompanyLogo symbol={alert.symbol} size={40}/><span><b>{names(alert.symbol)}</b><small>{alert.symbol}</small></span></Link></th>
        <td data-left>{alert.direction === "above" ? "It rises above " : alert.direction === "below" ? "It falls below " : "It reaches "}{format(alert.level)}</td>
        <td>{alert.triggered ? <b className="d-down">Reached {new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(alert.triggered.asOf))}</b> : distance === null ? "Price unavailable" : distance.toFixed(1) + "% away"}</td></tr>; })}</tbody></table></div>
      : <p className="d-note">No price alerts yet. Open a stock’s full chart and choose Alerts to set one.</p>}
  </section>;
}

function Spread({ symbols, group }: { symbols: string[]; group: (symbol: string) => string | undefined }) {
  const counts = new Map<string, number>();
  for (const symbol of symbols) { const kind = businessKind(symbol, group(symbol)); counts.set(kind, (counts.get(kind) ?? 0) + 1); }
  const parts = [...counts].sort((a, b) => b[1] - a[1]), [first, most] = parts[0], label = (kind: string) => businessKinds[kind as keyof typeof businessKinds].toLowerCase();
  return <section className="d-col" aria-labelledby="watch-spread"><h2 id="watch-spread" className="d-h2">Are you spread out?</h2>
    <div className="watch-spread" role="img" aria-label={parts.map(([kind, count]) => count + " " + label(kind)).join(", ")}>{parts.map(([kind, count]) => <i key={kind} data-kind={kind} style={{ flexGrow: count }}/>)}</div>
    <div className="d-legend">{parts.map(([kind]) => <span key={kind}><i className="d-dot" data-kind={kind}/>{businessKinds[kind as keyof typeof businessKinds]}</span>)}</div>
    <p>{parts.length === symbols.length ? "Every saved stock is in a different kind of business." : `${most} of your ${symbols.length} stocks are in one kind of business: ${label(first)}.${most >= 2 && most / symbols.length >= .35 ? " They often rise and fall together." : ""}`}</p>
  </section>;
}

export function WatchlistPanel({ stocks, researchSymbol }: { stocks: StockSummary[]; researchSymbol?:string }) {
  const { format } = useCurrency();
  const symbols = useWatchlist(), status = useWatchlistStatus();
  const { quotes, checkedAt } = useSessionQuoteReading(symbols, undefined, true), closes = useCloses(symbols), tags = useWhyScan(symbols, symbols);
  const firstBatch=useDisplayQuoteReading(symbols.slice(0,30));
  const secondBatch=useDisplayQuoteReading(symbols.slice(30,40));
  const companies={...firstBatch.companies,...secondBatch.companies};
  const completed={...firstBatch.quotes,...secondBatch.quotes};
  const saved = useSyncExternalStore(subscribeAlerts, readAlertSnapshot, () => "[]");
  const alerts = useMemo(() => parsePriceAlerts(saved).sort((a, b) => Number(!!b.triggered) - Number(!!a.triggered)), [saved]);
  const bySymbol = new Map(stocks.map(stock => [stock.symbol, stock]));
  const group = (symbol: string) => companies[symbol]?.sector ?? bySymbol.get(symbol)?.sector;
  const name = (symbol: string) => companies[symbol]?.name ?? bySymbol.get(symbol)?.name;
  const now = new Date(checkedAt || NaN), moveWindow = watchMoveWindow(now);
  const rows = symbols.map(symbol=>{
    const quote=watchMoveWithClose(symbol,quotes[symbol],completed[symbol],moveWindow);
    return {symbol,quote,reason:watchReason(alerts.find(alert=>alert.symbol===symbol&&alert.triggered),tags[symbol],quote,format)};
  });
  const urgent = rows.filter(row => row.reason), calm = rows.filter(row => !row.reason), count = urgent.length;
  const heatStocks = [...urgent, ...calm].map(({ symbol, reason, quote }) => ({ symbol, name: name(symbol), group: group(symbol), quote, closes: closes[symbol], reason, label: reason?.startsWith("Reached") ? "Price alert" : reason?.startsWith("New SEC") ? "SEC filing" : newsLine(tags[symbol]) ? "News" : null, news: newsLine(tags[symbol]) ? { headline: newsLine(tags[symbol])!, at: tags[symbol]?.at ?? null } : undefined }));
  const {gained:gainedSide,lost:lostSide,unchanged,unavailable,gainShare}=groupWatchMoves(heatStocks,now);
  const coverage=watchCoverageNote(symbols.length-unavailable.length,symbols.length);
  const sessionLabel = moveWindow.date ? `${moveWindow.regular ? "Regular U.S. session" : "Last completed U.S. session"} · ${moveWindow.date}` : "U.S. session unavailable";
  const moveScale = heatScale([...gainedSide, ...lostSide].map(stock => stock.quote?.changePercent));
  if (!symbols.length && status==="loading") return <p className="watch-empty" role="status">Loading your saved stocks…</p>;
  if (status==="unavailable") return <p className="watch-empty" role="status">Watchlist unavailable. Try again shortly.</p>;
  if (!symbols.length) return <div className="d-stack"><header className="d-col"><h1 className="d-h1">Save the stocks you care about</h1><p className="d-lede">They will show here, with anything new at the top.</p></header>
    <div className="d-block" data-kind="tech"><p className="watch-empty">You have not saved any stocks yet.</p><Link href="/screener" className="d-btn" data-soft>Find a stock</Link></div></div>;
  return <div className="d-stack">
    <div className="d-col" style={{ gap: 28 }}>
      <header className="d-between" style={{ alignItems: "center" }}>
        <div className="d-col" style={{ gap: 10 }}><h1 className="d-h1">{count === 0 ? "Your saved stocks" : `${words[count] ?? count} of your stocks ${count === 1 ? "needs" : "need"} a look`}</h1><p className="d-lede">{sessionLabel}. {coverage}</p></div>
        <Link href="/screener" className="d-btn">+ Add a stock</Link>
      </header>
      <div className="d-col" style={{ gap: 20 }}>{([["Gained", gainedSide, gainShare], ["Lost", lostSide, 1 - gainShare]] as const).filter(([, list]) => list.length).map(([title, list, part]) => <div key={title} className="d-col" style={{ gap: 10 }}>
        <h2 className="d-h2">{title}</h2><WatchHeat bySize share={lostSide.length && gainedSide.length ? part : 1} ariaLabel={"Saved stocks that " + title.toLowerCase()} stocks={list} scale={moveScale}/></div>)}</div>
    </div>
    {([["Unchanged",unchanged],["Price change unavailable",unavailable]] as const).filter(([,list])=>list.length).map(([title,list])=><section key={title} className="d-col" aria-label={title}><h2 className="d-h2">{title}</h2><div className="d-row" style={{flexWrap:"wrap",gap:10}}>{list.map(stock=><Link className="d-link" key={stock.symbol} href={"/stocks/"+encodeURIComponent(stock.symbol)}>{stock.symbol}</Link>)}</div></section>)}
    <WatchResearchNotes key={researchSymbol??"notes"} symbols={symbols} initialSymbol={researchSymbol}/>
    <div className="watch-lower"><Alerts alerts={alerts} quotes={quotes} names={symbol => { const full = name(symbol); return full ? shortCompanyName(full) : symbol; }}/><Spread symbols={symbols} group={group}/></div>
  </div>;
}

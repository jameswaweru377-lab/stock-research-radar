"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useWatchlist, importBrowserWatchlist } from "@/lib/use-watchlist";
import type { StockSummary } from "@/lib/data/types";
import { businessKind, businessKinds } from "../lib/business-color";
import { parsePriceAlerts, readAlertSnapshot, subscribeAlerts, type PriceAlert } from "../lib/market/chart-price-alerts";
import { shortCompanyName } from "../lib/market/company-name";
import type { SessionQuote } from "../lib/market/session-quote";
import { CompanyLogo } from "./company-logo";
import { useCurrency } from "./currency";
import { EvidenceSummary, ResearchEvidenceTable, WatchlistNews } from "./research-evidence-table";
import { StockTile } from "./stock-tile";
import { useCloses } from "./use-closes";
import { useCompanyNames } from "./use-company-names";
import { useSessionQuoteReading } from "./use-session-quotes";
import { useStudioEvidence } from "./use-studio-evidence";
import { useWhyScan, type WhyTag } from "./use-why-scan";
import { watchlistStocks } from "../lib/watchlist-stocks";

const words = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const bigMove = 5;
/** Why a saved stock deserves attention today, or null when nothing we checked is new. */
export function watchReason(alert: PriceAlert | undefined, tag: WhyTag | undefined, quote: SessionQuote | undefined, format: (price: number) => string) {
  if (alert?.triggered) return `Reached the ${format(alert.level)} alert you set`;
  if (tag?.kind === "sec") return "New SEC filing: " + tag.label;
  const move = quote?.changePercent;
  if (move != null && Math.abs(move) >= bigMove) return `${move > 0 ? "Jumped" : "Fell"} ${Math.abs(move).toFixed(1)}% ${quote!.status === "current" ? "today" : "in the last session"}`;
  return null;
}

/** Most big companies have some headline every day, so news alone is shown but does not push a stock to the top. */
const newsLine = (tag: WhyTag | undefined) => tag?.kind === "news" ? tag.detail.replace(/ \([^()]*UTC\).*$/, "") : null;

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

export function WatchlistPanel({ stocks }: { stocks: StockSummary[] }) {
  const { format } = useCurrency();
  const symbols = useWatchlist(), reading = useStudioEvidence(), [message, setMessage] = useState("");
  const { quotes } = useSessionQuoteReading(symbols), closes = useCloses(symbols), companies = useCompanyNames(symbols), tags = useWhyScan(symbols, symbols);
  const saved = useSyncExternalStore(subscribeAlerts, readAlertSnapshot, () => "[]");
  const alerts = useMemo(() => parsePriceAlerts(saved).sort((a, b) => Number(!!b.triggered) - Number(!!a.triggered)), [saved]);
  const bySymbol = new Map(stocks.map(stock => [stock.symbol, stock]));
  const tracked = watchlistStocks(symbols, stocks, companies, quotes);
  const group = (symbol: string) => companies[symbol]?.sector ?? bySymbol.get(symbol)?.sector;
  const name = (symbol: string) => companies[symbol]?.name ?? bySymbol.get(symbol)?.name;
  const rows = symbols.map(symbol => ({ symbol, reason: watchReason(alerts.find(alert => alert.symbol === symbol && alert.triggered), tags[symbol], quotes[symbol], format) }));
  const urgent = rows.filter(row => row.reason), calm = rows.filter(row => !row.reason), count = urgent.length;
  if (!symbols.length) return <div className="d-stack"><header className="d-col"><h1 className="d-h1">Save the stocks you care about</h1><p className="d-lede">They will show here, with anything new at the top.</p></header>
    <div className="d-block" data-kind="tech"><p className="watch-empty">You have not saved any stocks yet.</p><Link href="/screener" className="d-btn" data-soft>Find a stock</Link></div><SyncOptions message={message} setMessage={setMessage}/></div>;
  return <div className="d-stack">
    <div className="d-col" style={{ gap: 28 }}>
      <header className="d-between" style={{ alignItems: "center" }}>
        <div className="d-col" style={{ gap: 10 }}><h1 className="d-h1">{count === 0 ? "No surprises on your stocks" : `${words[count] ?? count} of your stocks ${count === 1 ? "needs" : "need"} a look`}</h1><p className="d-lede">{count ? "The ones with something new come first and get more room." : `We checked prices, filings and news for your ${symbols.length} saved ${symbols.length === 1 ? "stock" : "stocks"}.`}</p></div>
        <Link href="/screener" className="d-btn">+ Add a stock</Link>
      </header>
      <div className="watch-tiles">
        {urgent.length > 0 && <div className="d-row">{urgent.map(({ symbol, reason }) => <StockTile key={symbol} big symbol={symbol} name={name(symbol)} group={group(symbol)} quote={quotes[symbol]} closes={closes[symbol]} note={reason!}/>)}</div>}
        {calm.length > 0 && <div className="d-row">{calm.map(({ symbol }) => <StockTile key={symbol} symbol={symbol} name={name(symbol)} group={group(symbol)} quote={quotes[symbol]} closes={closes[symbol]} note={newsLine(tags[symbol]) ?? "Nothing new"}/>)}</div>}
      </div>
    </div>
    <div className="watch-lower"><Alerts alerts={alerts} quotes={quotes} names={symbol => { const full = name(symbol); return full ? shortCompanyName(full) : symbol; }}/><Spread symbols={symbols} group={group}/></div>
    {tracked.length > 0 && <section className="d-col" aria-labelledby="watch-evidence"><h2 id="watch-evidence" className="d-h2">What we know about each one</h2><ResearchEvidenceTable stocks={tracked} reading={reading} saved/></section>}
    <div className="watch-news"><WatchlistNews stocks={tracked} reading={reading}/></div>
    <SyncOptions message={message} setMessage={setMessage}>
      <EvidenceSummary stocks={tracked} reading={reading} title="Your saved research"/>
      {symbols.length > tracked.length && <p>No research profile yet: {symbols.filter(symbol => !bySymbol.has(symbol)).map((symbol, index) => <span key={symbol}>{index > 0 && ", "}<Link href={"/stocks/" + encodeURIComponent(symbol)} className="d-link">{symbol}</Link></span>)}</p>}
    </SyncOptions>
  </div>;
}

function SyncOptions({ message, setMessage, children }: { message: string; setMessage: (message: string) => void; children?: React.ReactNode }) {
  return <details className="studio-details"><summary>Research coverage and sync</summary><div className="d-col">{children}
    <p className="d-note">Your list is saved to your signed-in account. A list kept only in this browser is never imported by itself.</p>
    <div className="d-row"><button type="button" className="control" onClick={async () => { if (window.confirm("Import your existing browser watchlist into your account?")) setMessage(await importBrowserWatchlist() || "Browser list imported."); }}>Import previous browser watchlist</button><Link href="/account" className="control">Account and sync</Link></div>
    <p role="status">{message}</p></div></details>;
}

"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cryptoChartHref, cryptoOverviewHref, cryptoPairs, type CryptoPair, type CryptoQuote } from "../lib/market/crypto-market";
import type { BusinessKind } from "../lib/business-color";
import { normalMove } from "../lib/market/normal-move";
import { toggleWatchlist, useWatchlist } from "../lib/use-watchlist";
import { CompanyLogo } from "./company-logo";
import { compactNumber } from "./symbol-research";
import { useCloses } from "./use-closes";

type Sort = "default" | "gainers" | "losers";
type Row = { symbol: CryptoPair; name: string; quote?: CryptoQuote; stale: boolean; move: number | null };
const money = (n: number | null | undefined) => n == null ? "Unavailable" : n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: n < 10 ? 4 : 2, maximumFractionDigits: n < 10 ? 4 : 2 });
const pct = (n: number | null | undefined) => n == null ? "Unavailable" : (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(2) + "%";
const tone = (n: number | null | undefined) => n == null || n === 0 ? undefined : n > 0 ? "d-up" : "d-down";
const at = (time: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(time)) + " EAT";
const bubble: Record<CryptoPair, BusinessKind> = { "BTC/USD": "shop", "ETH/USD": "media", "SOL/USD": "energy", "AVAX/USD": "health" };

/** About 90 completed daily closes per coin, for the 30-day move and the size of a normal day. */
function useCoinCloses() {
  const [closes, setCloses] = useState<Partial<Record<CryptoPair, number[]>>>({});
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      for (const { symbol } of cryptoPairs) {
        try {
          const response = await fetch("/api/crypto/market?" + new URLSearchParams({ symbol, interval: "1d" }), { credentials: "same-origin", cache: "no-store", signal: controller.signal });
          const data = response.ok ? await response.json() as { chart?: { bars?: { close: number; timestamp: string }[] } } : null, today = new Date().toISOString().slice(0, 10);
          const values = (data?.chart?.bars ?? []).filter(bar => bar.timestamp.slice(0, 10) < today && bar.close > 0).map(bar => bar.close).slice(-90);
          if (values.length > 1 && !controller.signal.aborted) setCloses(old => ({ ...old, [symbol]: values }));
        } catch { if (controller.signal.aborted) return; }
      }
    })();
    return () => controller.abort();
  }, []);
  return closes;
}

export function CryptoCoins({ rows, sort, onSort, loading, error, onRefresh, refreshDisabled }: { rows: Row[]; sort: Sort; onSort: (sort: Sort) => void; loading: boolean; error?: string | null; onRefresh: () => void; refreshDisabled: boolean }) {
  const watchlist = useWatchlist(), closes = useCoinCloses(), stocks = useCloses(["SPY", "NVDA"]), [message, setMessage] = useState("");
  const bitcoin = rows.find(row => row.symbol === "BTC/USD"), saved = watchlist.includes("BTC/USD");
  const traded = (row: Row) => row.quote?.utcDay && !row.stale ? row.quote.utcDay.volume * row.quote.midpoint : null;
  const most = Math.max(...rows.map(row => traded(row) ?? 0));
  // Area follows the dollars traded today on this US market; a floor keeps the smallest label readable.
  const bubbles = [...rows].sort((a, b) => (traded(b) ?? 0) - (traded(a) ?? 0)).map(row => ({ row, size: most > 0 ? Math.max(.36, Math.sqrt((traded(row) ?? 0) / most)) : .6 }));
  const ride = [["S&P 500", "ink", normalMove(stocks.SPY)], ["NVIDIA", "tech", normalMove(stocks.NVDA)], ...cryptoPairs.map(pair => [pair.name, pair.symbol === "BTC/USD" ? "coin" : bubble[pair.symbol], normalMove(closes[pair.symbol])])] as [string, string, number | null][];
  const known = ride.filter(([, , move]) => move !== null), wildest = Math.max(...known.map(([, , move]) => move!), 1), top = [...known].sort((a, b) => b[2]! - a[2]!)[0], base = ride[0][2];
  const month = (symbol: CryptoPair) => { const line = closes[symbol], first = line?.at(-31), last = line?.at(-1); return first && last ? (last / first - 1) * 100 : null; };
  return <div className="d-stack">
    <section className="d-hero coins-hero" data-kind="coin" aria-label="Bitcoin now">
      <div><h1>Bitcoin</h1><strong className="d-big">{loading && !bitcoin?.quote ? "Loading…" : bitcoin?.quote ? "$" + Math.round(bitcoin.quote.midpoint).toLocaleString("en-US") : "Unavailable"}</strong>
        <p className="coins-move">{bitcoin?.move == null ? "Change since midnight UTC is unavailable" : `${bitcoin.move > 0 ? "Up" : bitcoin.move < 0 ? "Down" : "No change"} ${bitcoin.move ? Math.abs(bitcoin.move).toFixed(2) + "% " : ""}since midnight UTC`}</p>
        <p>Crypto trades all day and all night, so there is no closing time here.{bitcoin?.quote && ` ${bitcoin.stale ? "This price is old: " : "Price at "}${at(bitcoin.quote.asOf)}.`}</p>
        <div className="d-row"><Link className="d-btn" href={cryptoChartHref("BTC/USD")} prefetch={false}>Open the chart</Link><button type="button" className="d-btn" data-second onClick={async () => setMessage(await toggleWatchlist("BTC/USD"))}>{saved ? "✓ On your watchlist" : "Add to watchlist"}</button></div>{message && <p role="alert">{message}</p>}</div>
      <div className="coins-bubbles" aria-label="Coins, sized by how much was traded today">{bubbles.map(({ row, size }) => <Link key={row.symbol} href={cryptoOverviewHref(row.symbol)} prefetch={false} data-kind={bubble[row.symbol]} style={{ "--size": size } as React.CSSProperties} title={row.name + (traded(row) ? ", $" + compactNumber(traded(row)!) + " traded today" : "")}><b>{row.name}</b><span>{row.move === null ? "—" : pct(row.move)}</span></Link>)}</div>
    </section>
    <div className="coins-lower">
      <section className="d-col" aria-labelledby="all-coins"><div className="d-between" style={{ alignItems: "center" }}><h2 id="all-coins" className="d-h2">All coins</h2>
        <div className="d-tabs" role="group" aria-label="Order">{([["default", "Biggest first"], ["gainers", "Rising"], ["losers", "Falling"]] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={sort === value} onClick={() => onSort(value)}>{label}</button>)}<button type="button" disabled={refreshDisabled} onClick={onRefresh}>Refresh</button></div></div>
        {error && <p className="d-note" role="status">{error}</p>}
        <div className="d-scroll" tabIndex={0} role="region" aria-label="Cryptocurrency markets"><table className="d-table"><thead><tr><th scope="col">Coin</th><th scope="col">Price</th><th scope="col">Today, UTC</th><th scope="col">30 days</th><th scope="col">Traded today</th><th scope="col">Sell at</th><th scope="col">Buy at</th><th scope="col">Price time</th></tr></thead>
          <tbody aria-busy={loading}>{rows.map(row => { const q = row.quote, change = month(row.symbol), dollars = traded(row); return <tr key={row.symbol}><th scope="row"><Link className="d-name" href={cryptoOverviewHref(row.symbol)} prefetch={false}><CompanyLogo symbol={row.symbol} size={40}/><span><b>{row.name}</b><small>{row.symbol}</small></span></Link></th>
            <td><b>{loading && !q ? "Loading…" : money(q?.midpoint)}</b>{q && row.stale && <small className="d-down"> Old price</small>}</td><td className={tone(row.move)}>{row.move === null ? "—" : pct(row.move)}</td><td className={tone(change)}>{change === null ? "—" : pct(change)}</td><td title="US market of one provider (Alpaca), not the whole world">{dollars === null ? "—" : "$" + compactNumber(dollars)}</td><td>{q ? money(q.bid) : "—"}</td><td>{q ? money(q.ask) : "—"}</td><td className="d-note">{q ? at(q.asOf) : "Unavailable"}</td></tr>; })}</tbody></table></div>
        <p className="d-note">Price is halfway between the best buy and sell price on Alpaca’s US crypto market. “Traded today” counts that market only, since midnight UTC. Research only.</p>
      </section>
      <section className="d-block" data-kind="energy" data-soft aria-labelledby="ride"><h2 id="ride" className="d-h2">How rough is the ride?</h2><p className="d-note">A normal day’s move, up or down, over about three months</p>
        <dl className="coins-ride">{ride.map(([label, kind, move]) => <div key={label}><dt>{label}</dt><dd><span><i data-kind={kind === "ink" ? undefined : kind} style={{ width: move === null ? 0 : Math.max(4, move / wildest * 100) + "%" }}/></span><b>{move === null ? "—" : move.toFixed(1) + "%"}</b></dd></div>)}</dl>
        {top && base !== null && top[2]! > base && <p>On a normal day {top[0]} moves about {(top[2]! / base).toFixed(0)} times as much as the S&amp;P 500, so a small amount of it can swing your total a lot.</p>}
      </section>
    </div>
  </div>;
}

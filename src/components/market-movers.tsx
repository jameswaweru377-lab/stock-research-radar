"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CompanyLogo } from "./company-logo";
import { marketSessionOpen } from "../lib/studio/market-session";
import type { MarketMover, MarketMoversFeedResult, MarketMoversResult } from "../lib/market/alpaca-movers";

type ViewState = { result: MarketMoversResult | null; loading: boolean; error: string | null };
const money = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 });
const percent = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
const compact = (value: number) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
const time = (value: string | null) => value ? new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short" }).format(new Date(value)) : "Unavailable";

function MoversTable({ title, rows, side, feed }: { title: string; rows: MarketMover[]; side: "gainer" | "loser"; feed: MarketMoversFeedResult["feed"] }) {
  const color = side === "gainer" ? "text-emerald-500" : "text-rose-500";
  return <section className="panel overflow-hidden" aria-label={title}>
    <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-3 py-3 sm:px-4">
      <h2 className="font-semibold text-sm">{title}</h2>
      <span className="muted text-xs">{rows.length} stocks</span>
    </div>
    {rows.length ? <div className="w-full overflow-hidden">
      <table className="data-table market-movers-table text-xs">
        <colgroup><col style={{width:"5%"}}/><col style={{width:"34%"}}/><col style={{width:"17%"}}/><col style={{width:"13%"}}/><col style={{width:"18%"}}/><col style={{width:"13%"}}/></colgroup>
        <thead><tr><th scope="col">#</th><th scope="col">Company</th><th scope="col" className="text-right">Price</th><th scope="col" className="text-right">{feed === "Delayed SIP" ? "SIP Vol." : "IEX Vol."}</th><th scope="col" className="text-right">Turnover</th><th scope="col" className="text-right">Move</th></tr></thead>
        <tbody>{rows.map((row, index) => <tr key={row.symbol}>
          <td className="muted tabular-nums">{index + 1}</td>
          <th scope="row" className="min-w-0">
            <Link href={`/discover/${encodeURIComponent(row.symbol)}`} className="flex items-center gap-2 no-underline hover:underline">
              <CompanyLogo symbol={row.symbol} size={21}/>
              <span className="min-w-0"><span className="block font-semibold text-[var(--ink)]">{row.symbol}</span><span className="block max-w-full truncate text-[10px] font-normal muted">{row.name}{row.splitAdjusted ? " · split-adjusted" : ""}</span></span>
            </Link>
          </th>
          <td className="whitespace-nowrap text-right tabular-nums">{money(row.price)}</td>
          <td className="whitespace-nowrap text-right tabular-nums">{compact(row.volume)}</td>
          <td className="whitespace-nowrap text-right tabular-nums">{money(row.turnover)}</td>
          <td className={`whitespace-nowrap text-right font-semibold tabular-nums ${color}`}>{percent(row.percentChange)}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="muted p-4 text-sm">No verified movers for this side of the market.</p>}
  </section>;
}

export function MarketMovers() {
  const [state, setState] = useState<ViewState>({ result: null, loading: true, error: null });
  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/market-movers", { cache: "no-store", credentials: "same-origin", signal });
      const payload = await response.json() as MarketMoversResult;
      if (!response.ok && payload.status !== "unavailable") throw new Error("Market movers request failed.");
      setState({ result: payload, loading: false, error: null });
    } catch (error) {
      if (signal?.aborted) return;
      setState(previous => ({ ...previous, loading: false, error: error instanceof Error ? error.message : "Market movers could not refresh." }));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    let lastRequest = 0;
    const tick = async () => {
      if (controller.signal.aborted || document.visibilityState !== "visible" || busy) return;
      const now = Date.now();
      if (!marketSessionOpen(new Date(now)) && now - lastRequest < 60_000) return;
      lastRequest = now;
      busy = true;
      try { await refresh(controller.signal); } finally { busy = false; }
    };
    void tick();
    const timer = window.setInterval(() => { void tick(); }, 10_000);
    const onVisibility = () => { if (document.visibilityState === "visible") void tick(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { controller.abort(); window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisibility); };
  }, [refresh]);

  const result = state.result;
  const broad = result?.broadMarket?.status === "ok" ? result.broadMarket : result?.feed === "Delayed SIP" ? result : null;
  const liveIex = result?.liveIex?.status === "ok" ? result.liveIex : result?.feed === "IEX" ? result : null;
  const primary = broad ?? liveIex ?? result;
  const isLiveIex = Boolean(liveIex?.session === "regular");
  const isBroad = primary?.feed === "Delayed SIP";
  const coverage = primary?.coverage;
  return <div className="space-y-3">
    <section className="panel flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex h-2 w-2 rounded-full ${isLiveIex ? "bg-emerald-500" : "bg-amber-500"}`} aria-hidden="true"/>
          <strong className="text-sm">{isBroad ? "Broad US market coverage" : isLiveIex ? "Real-time IEX market" : primary?.session === "last-completed" ? "Last completed US session" : "Connecting to market data"}</strong>
          <span className="badge" data-status={isLiveIex ? "ok" : primary?.status === "unavailable" ? "unavailable" : "delayed"}>{isBroad ? "15-minute delayed SIP" : isLiveIex ? "Live IEX · one venue" : primary?.status === "unavailable" ? "Unavailable" : "Waiting"}</span>
        </div>
        <p className="muted mt-1 text-xs">Latest verified trade: {time(primary?.lastUpdated ?? null)} · Checked: {time(primary?.checkedAt ?? null)}</p>
        {coverage && <p className="muted mt-1 text-xs">{coverage.freshTrades.toLocaleString("en-US")} fresh trades from {coverage.eligibleCommonStocks.toLocaleString("en-US")} eligible common stocks · {coverage.staleOrInvalid.toLocaleString("en-US")} stale or invalid · {coverage.missingSnapshots.toLocaleString("en-US")} missing snapshots · {coverage.splitAdjustedStocks.toLocaleString("en-US")} split-adjusted</p>}
      </div>
      <div className="text-right">
        <p className="font-semibold text-sm tabular-nums">10-second refresh</p>
        <p className="muted text-xs">Cached full-universe scan</p>
      </div>
    </section>

    {primary?.status === "ok" ? <>
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <MoversTable title={`Top 10 gainers · ${primary.feed}`} rows={primary.gainers} side="gainer" feed={primary.feed}/>
        <MoversTable title={`Top 10 losers · ${primary.feed}`} rows={primary.losers} side="loser" feed={primary.feed}/>
      </div>
      {liveIex && broad && <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <MoversTable title="Live IEX gainers · one venue" rows={liveIex.gainers.slice(0,5)} side="gainer" feed="IEX"/>
        <MoversTable title="Live IEX losers · one venue" rows={liveIex.losers.slice(0,5)} side="loser" feed="IEX"/>
      </div>}
      <p className="muted px-1 text-xs">{isBroad ? "The main ranking uses 15-minute delayed SIP data across US exchanges. The separate live IEX tables use real-time trades from one venue, so their prices and rankings can differ. Each list uses one feed consistently, including its own previous close, volume and turnover." : "The fallback ranking uses real-time IEX trades from one venue. It cannot represent every US exchange. The broad 15-minute delayed SIP feed is currently unavailable. Prices, previous close, volume and turnover use the same feed."} Verified forward and reverse splits are applied to the previous close. Warrants, units, rights, preferred shares, funds and ETFs are excluded. A mover ranking is descriptive, not an investment recommendation.</p>
    </> : <section className="panel p-4" role="status">
      <p className="font-semibold text-sm">{state.loading ? "Scanning the eligible US-stock universe..." : "Live market movers unavailable"}</p>
      <p className="muted mt-1 text-sm">{primary?.reason ?? result?.broadMarket?.reason ?? state.error ?? "Waiting for the market-data service."}</p>
      {state.error && <button type="button" className="control mt-3" onClick={() => void refresh()}>Retry now</button>}
    </section>}
  </div>;
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CompanyLogo } from "./company-logo";
import { marketSessionOpen } from "../lib/studio/market-session";
import type { MarketMover, MarketMoversResult } from "../lib/market/alpaca-movers";

type ViewState = { result: MarketMoversResult | null; loading: boolean; error: string | null };
const money = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 });
const percent = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
const time = (value: string | null) => value ? new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short" }).format(new Date(value)) : "Unavailable";

function MoversTable({ title, rows, side }: { title: string; rows: MarketMover[]; side: "gainer" | "loser" }) {
  const color = side === "gainer" ? "text-emerald-500" : "text-rose-500";
  return <section className="panel overflow-hidden" aria-label={title}>
    <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-3 py-3 sm:px-4">
      <h2 className="font-semibold text-sm">{title}</h2>
      <span className="muted text-xs">{rows.length} stocks</span>
    </div>
    {rows.length ? <div className="w-full overflow-hidden">
      <table className="data-table market-movers-table text-xs">
        <colgroup><col style={{width:"7%"}}/><col style={{width:"41%"}}/><col style={{width:"18%"}}/><col style={{width:"17%"}}/><col style={{width:"17%"}}/></colgroup>
        <thead><tr><th scope="col">#</th><th scope="col">Company</th><th scope="col" className="text-right">Price</th><th scope="col" className="text-right">Change</th><th scope="col" className="text-right">Move</th></tr></thead>
        <tbody>{rows.map((row, index) => <tr key={row.symbol}>
          <td className="muted tabular-nums">{index + 1}</td>
          <th scope="row" className="min-w-0">
            <Link href={`/discover/${encodeURIComponent(row.symbol)}`} className="flex items-center gap-2 no-underline hover:underline">
              <CompanyLogo symbol={row.symbol} size={21}/>
              <span className="min-w-0"><span className="block font-semibold text-[var(--ink)]">{row.symbol}</span><span className="block max-w-full truncate text-[10px] font-normal muted">{row.name}</span></span>
            </Link>
          </th>
          <td className="whitespace-nowrap text-right tabular-nums">{money(row.price)}</td>
          <td className={`whitespace-nowrap text-right tabular-nums ${color}`}>{row.change > 0 ? "+" : ""}{money(row.change)}</td>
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
  const isLive = result?.session === "regular" && result.status === "ok";
  return <div className="space-y-3">
    <section className="panel flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex h-2 w-2 rounded-full ${isLive ? "bg-emerald-500" : "bg-amber-500"}`} aria-hidden="true"/>
          <strong className="text-sm">{isLive ? "Today&apos;s US session" : result?.session === "last-completed" ? "Last completed US session" : "Connecting to live market data"}</strong>
          <span className="badge" data-status={isLive ? "ok" : result?.status === "unavailable" ? "unavailable" : "delayed"}>{isLive ? "Live IEX validated" : result?.status === "unavailable" ? "Unavailable" : "Waiting"}</span>
        </div>
        <p className="muted mt-1 text-xs">Provider timestamp: {time(result?.lastUpdated ?? null)} · Checked: {time(result?.checkedAt ?? null)}</p>
      </div>
      <div className="text-right">
        <p className="font-semibold text-sm tabular-nums">10-second refresh</p>
        <p className="muted text-xs">10 seconds during market hours</p>
      </div>
    </section>

    {result?.status === "ok" ? <>
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <MoversTable title="Top 10 gainers" rows={result.gainers} side="gainer"/>
        <MoversTable title="Top 10 losers" rows={result.losers} side="loser"/>
      </div>
      <p className="muted px-1 text-xs">Ranked separately by today&apos;s percentage move. Uses Alpaca&apos;s market-movers ranking, independently checked against fresh IEX trades and split-adjusted reference prices. Funds, ETFs, warrants, units and rights are excluded. Not an investment recommendation.</p>
    </> : <section className="panel p-4" role="status">
      <p className="font-semibold text-sm">{state.loading ? "Loading market movers..." : "Live market movers unavailable"}</p>
      <p className="muted mt-1 text-sm">{result?.reason ?? state.error ?? "Waiting for the market-data service."}</p>
      {state.error && <button type="button" className="control mt-3" onClick={() => void refresh()}>Retry now</button>}
    </section>}
  </div>;
}

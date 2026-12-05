"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CompanyLogo } from "./company-logo";
import { marketSessionState } from "../lib/studio/market-session";
import type { MarketMover, MarketMoversResult } from "../lib/market/alpaca-movers";

type ViewState = { result: MarketMoversResult | null; loading: boolean; error: string | null };
const money = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 });
const percent = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
const compact = (value: number) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
const time = (value: string | null) => value ? new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Nairobi", hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short" }).format(new Date(value)) : "Unavailable";

function MoversTable({ title, rows, side, feed }: { title: string; rows: MarketMover[]; side: "gainer" | "loser"; feed: "IEX" | "SIP" }) {
  const color = side === "gainer" ? "text-emerald-500" : "text-rose-500";
  return <section className="panel overflow-hidden" aria-label={title}>
    <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-3 py-3 sm:px-4">
      <h2 className="font-semibold text-sm">{title}</h2>
      <span className="muted text-xs">{rows.length} securities</span>
    </div>
    {rows.length ? <div className="w-full overflow-hidden">
      <table className="data-table market-movers-table text-xs">
        <colgroup><col style={{width:"7%"}}/><col style={{width:feed==="SIP"?"48%":"32%"}}/><col style={{width:"20%"}}/>{feed==="IEX"&&<><col style={{width:"13%"}}/><col style={{width:"15%"}}/></>}<col style={{width:feed==="SIP"?"25%":"13%"}}/></colgroup>
        <thead><tr><th scope="col">#</th><th scope="col">Company</th><th scope="col" className="text-right">Price</th>{feed==="IEX"&&<><th scope="col" className="text-right">IEX Vol.</th><th scope="col" className="text-right">Turnover</th></>}<th scope="col" className="text-right">Move</th></tr></thead>
        <tbody>{rows.map((row, index) => <tr key={row.symbol}>
          <td className="muted tabular-nums" title={row.providerRank? "Provider overall rank "+row.providerRank:undefined}>{row.providerRank ?? index + 1}</td>
          <th scope="row" className="min-w-0">
            <Link href={`/chart/${encodeURIComponent(row.symbol)}`} className="flex items-center gap-2 no-underline hover:underline">
              <CompanyLogo symbol={row.symbol} size={21}/>
              <span className="min-w-0"><span className="block font-semibold text-[var(--ink)]">{row.symbol}</span><span className="block max-w-full truncate text-[10px] font-normal muted">{row.name===row.symbol?"Listing details unavailable":row.name}{row.splitAdjusted ? " · split check" : ""}</span></span>
            </Link>
          </th>
          <td className="whitespace-nowrap text-right tabular-nums">{money(row.price)}</td>
          {feed==="IEX"&&<><td className="whitespace-nowrap text-right tabular-nums">{row.volume===null?"N/A":compact(row.volume)}</td>
          <td className="whitespace-nowrap text-right tabular-nums">{row.turnover===null?"N/A":money(row.turnover)}</td></>}
          <td className={`whitespace-nowrap text-right font-semibold tabular-nums ${color}`}>{percent(row.percentChange)}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="muted p-4 text-sm">No verified movers for this side of the market.</p>}
  </section>;
}

export function MarketMovers() {
  const [side,setSide]=useState<"gainer"|"loser">("gainer");
  const [query,setQuery]=useState("");
  const [scope,setScope]=useState<"common"|"all">("common");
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
      const sessionState=marketSessionState(new Date(now));
      if (sessionState==="closed" && lastRequest !== 0) return;
      if (sessionState==="overnight" && lastRequest !== 0 && now-lastRequest<30_000) return;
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
  const resultAge=Date.now()-Date.parse(result?.lastUpdated??"");
  const isLive = result?.session === "regular" && result.status === "ok" && !state.error && !!result.lastUpdated && resultAge >= -5000 && resultAge <= 180_000;
  const isExtendedFresh=(result?.session==="pre-market"||result?.session==="after-hours"||result?.session==="overnight")&&result.status==="ok"&&!state.error&&!!result.lastUpdated&&resultAge>=-5000&&resultAge<=20*60_000;
  const sessionLabel=marketSessionState(new Date())==="regular"?"Regular":marketSessionState(new Date())==="pre-market"?"Pre-market":marketSessionState(new Date())==="after-hours"?"After-hours":marketSessionState(new Date())==="overnight"?"Overnight":"Closed";
  const coverage = result?.coverage;
  const common=result?.commonStocks;
  const gainers=scope==="common"?common?.gainers??[]:result?.gainers??[];
  const losers=scope==="common"?common?.losers??[]:result?.losers??[];
  const selected=(side==="gainer"?gainers:losers).filter(row=>(row.symbol+" "+row.name).toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="space-y-3">
    <section className="panel flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex h-2 w-2 rounded-full ${isLive ? "bg-emerald-500" : "bg-amber-500"}`} aria-hidden="true"/>
          <strong className="text-sm">{isLive ? "Today's regular session" : isExtendedFresh ? (result?.session==="pre-market"?"Pre-market ranking":result?.session==="after-hours"?"After-hours ranking":"Overnight ranking") : result?.session === "last-completed" ? "Last completed US session" : result?.status==="ok"?"Last retrieved ranking":"Connecting to market screener"}</strong>
          <span className="badge" data-status={isLive ? "ok" : result?.status === "unavailable" ? "unavailable" : "delayed"}>{isLive ? (result?.feed==="SIP"?"SIP consolidated ranking":"IEX-only ranking") : isExtendedFresh ? (result?.session==="overnight"?"Overnight ranking":"Extended-hours SIP") : result?.status === "unavailable" ? "Unavailable" : "Last available"}</span>
        </div>
        <p className="muted mt-1 text-xs">Provider ranking as of: {time(result?.lastUpdated ?? null)} · Checked: {time(result?.checkedAt ?? null)}</p>
        {result?.feed==="IEX" && coverage && <p className="muted mt-1 text-xs">{coverage.freshTrades.toLocaleString("en-US")} fresh trades from {coverage.eligibleCommonStocks.toLocaleString("en-US")} eligible common stocks · {coverage.staleOrInvalid.toLocaleString("en-US")} stale or invalid · {coverage.missingSnapshots.toLocaleString("en-US")} missing snapshots · {coverage.splitAdjustedStocks.toLocaleString("en-US")} split-adjusted</p>}
      </div>
      <div className="text-right">
        <p className="font-semibold text-sm tabular-nums">10-second refresh</p>
        <p className="muted text-xs">Provider ranking cached 15s</p>
      </div>
    </section>

    {state.error&&result?.status==="ok"&&<p role="status" className="muted text-xs">Refresh failed. The last retrieved ranking is shown with its provider timestamp; it is not labeled live.</p>}
    {result?.status === "ok" ? <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[
        ["Ranked gainers",gainers.length,"Verified ranking subset"],
        ["Ranked losers",losers.length,"Verified ranking subset"],
        ["Ranked movers +20%",gainers.filter(row=>row.percentChange>=20).length,"Not a market-wide count"],
        ["Session",sessionLabel,"US equity session"]
      ].map(([label,value,detail])=><section key={label} className="panel p-4"><p className="muted text-xs">{label}</p><p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p><p className="muted mt-1 text-xs">{detail}</p></section>)}</div>
      <section className="panel p-3">
        <div role="group" aria-label="Ranking scope" className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={scope==="common"} onClick={()=>setScope("common")} className={"control "+(scope==="common"?"border-[var(--accent)] font-semibold":"")}>Common stocks</button>
          <button type="button" aria-pressed={scope==="all"} onClick={()=>setScope("all")} className={"control "+(scope==="all"?"border-[var(--accent)] font-semibold":"")}>All listed securities</button>
        </div>
        <p className="muted mt-2 text-xs">{scope==="common"?"Verified common/ordinary shares from up to 50 consolidated gainers and 50 losers; Momentum Radar monitors the top 25 of these gainers. Unclassified instruments are excluded.":"Provider top 50 per side, including warrants and ETFs."}</p>
        {scope==="common"&&common?.status==="ready"&&<p className="muted mt-1 text-xs">{common.gainerCandidates} gainer candidates · {common.loserCandidates} loser candidates · {common.unknownGainers+common.unknownLosers} unclassified · fewer than ten are shown if ten cannot be verified.</p>}
      </section>
      {scope==="common"&&common?.status!=="ready"?<section className="panel p-4" role="status"><p className="font-semibold">Common-stock ranking unavailable</p><p className="muted text-sm">{common?.reason??"Listing classification unavailable."} The unfiltered ranking remains available.</p></section>: <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)]">
          <div role="group" aria-label="Mover direction" className="flex gap-1">{(["gainer","loser"] as const).map(value=><button key={value} type="button" aria-pressed={side===value} onClick={()=>setSide(value)} className={"border-b-2 px-4 py-3 text-sm font-semibold "+(side===value?"border-[var(--accent)]":"border-transparent muted")}>{value==="gainer"?"Top gainers":"Top losers"}</button>)}</div>
          <input type="search" aria-label="Filter ranked stocks" placeholder="Filter ticker or company" className="control w-full sm:w-64" value={query} onChange={event=>setQuery(event.target.value)}/>
        </div>
        <MoversTable title={side==="gainer"?"Top gainers":"Top losers"} rows={selected} side={side} feed={result.feed}/>
      </div>}
      <p className="muted px-1 text-xs">{result.feed==="SIP"?"Alpaca consolidated SIP screener order and split-adjusted price changes. The common-stock view excludes warrants, funds, rights and unclassified names; it is bounded to the provider’s top 50 per side. Volume/turnover are not supplied by this endpoint. Rankings update at the provider’s cadence, not on every trade.":"IEX-only scan; not a consolidated-market ranking."} A mover ranking is descriptive, not an investment recommendation.</p>
    </> : <section className="panel p-4" role="status">
      <p className="font-semibold text-sm">{state.loading ? "Loading the consolidated US market screener..." : "Live market movers unavailable"}</p>
      <p className="muted mt-1 text-sm">{result?.reason ?? state.error ?? "Waiting for the market-data service."}</p>
      {state.error && <button type="button" className="control mt-3" onClick={() => void refresh()}>Retry now</button>}
    </section>}
  </div>;
}

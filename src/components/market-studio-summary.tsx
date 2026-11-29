"use client";
import Link from "next/link";
import { useState } from "react";
import { percent, usd } from "../lib/data/format";
import { useStudioEvidence } from "./use-studio-evidence";
import { WorkspaceChart } from "./workspace-chart";

export function MarketStudioSummary() {
  const reading = useStudioEvidence();
  const market = reading.snapshot?.market;
  const p = market?.performance;
  const [range, setRange] = useState<"1m" | "3m" | "6m" | "1y">("1y");
  const ranges = { "1m": 31, "3m": 93, "6m": 186, "1y": 366 };
  const from = p?.asOf ? Date.parse(p.asOf) - ranges[range] * 86_400_000 : 0;
  const points = p?.points.filter(point => Date.parse(point.date) >= from).map(point => ({ date:point.date,value:point.close })) ?? [];
  const sectorValues: Record<string, number[]> = {};
  for (const company of reading.snapshot?.companies ?? []) {
    const value = company.performance.returns["6m"];
    if (company.performance.status === "ok" && company.performance.asOf === p?.asOf && value !== null && Number.isFinite(value)) {
      (sectorValues[company.sector] ??= []).push(value);
    }
  }
  const sectors = Object.entries(sectorValues).map(([sector, values]) => ({sector,count:values.length,average:values.reduce((sum,v)=>sum+v,0)/values.length})).sort((a,b)=>b.average-a.average);
  const max = Math.max(1, ...sectors.map(row=>Math.abs(row.average)));
  const status = reading.state === "loading" ? "Checking data" : p?.status ?? "Unavailable";
  const metrics = [
    ["20-session mean", usd(p?.sma20 ?? null)], ["50-session mean", usd(p?.sma50 ?? null)], ["200-session mean", usd(p?.sma200 ?? null)],
    ["Volatility", percent(p?.volatility ?? null)], ["14-session RSI", p?.technicals?.rsi14 == null ? "Unavailable" : p.technicals.rsi14.toFixed(1)],
    ["14-session ATR", usd(p?.technicals?.atr14 ?? null)],
  ];
  return <div className="studio-stack">
    <section className="panel studio-card">
      <div className="studio-card-title"><div><p className="eyebrow">Automatic market research · SPY</p><h2>Market regime</h2></div><span className="studio-chip" data-tone={market?.regime === "Bullish trend" ? "positive" : market?.regime === "Crisis conditions" || market?.regime === "High volatility" || market?.regime === "Bearish trend" ? "warning" : undefined}>{market?.regime ?? "Unavailable"}</span></div>
      <p>{market?.summary ?? "A regime requires validated market observations. No current condition is inferred while data is unavailable."}</p>
      <p className="studio-meta">{p?.source ?? "Alpaca IEX · Source pending"} · {p?.asOf ?? "No completed session"} · {status}</p>
    </section>
    <div className="studio-grid" data-layout="chart-risk">
      <section className="panel studio-card">
        <div className="studio-card-title"><h2>SPY · US market reference</h2><span className="studio-chip">{status}</span></div>
        <div className="flex flex-wrap items-baseline gap-3"><strong className="text-2xl font-bold tabular-nums">{usd(p?.latestClose ?? null)}</strong><span className="studio-meta">Completed daily close · {percent(p?.returns["1d"] ?? null)} 1D</span></div>
        <div className="studio-range flex flex-wrap gap-1" role="group" aria-label="Market chart period">{(["1m","3m","6m","1y"] as const).map(period=><button key={period} type="button" className={period===range?"action":"control"} aria-pressed={period===range} onClick={()=>setRange(period)}>{period.toUpperCase()}</button>)}</div>
        <WorkspaceChart points={points} label="SPY completed daily prices" format={value=>usd(value)}/>
        <p className="studio-meta">Split-adjusted USD closes; excludes dividends. Single-exchange IEX data, not a live S&amp;P 500 index quote. {p?.reason ?? ""}</p>
      </section>
      <aside className="panel studio-card">
        <h2 className="font-semibold">What this means</h2><p className="studio-callout">SPY tracks large US companies. We use it as a consistent reference to understand whether the broader group is rising, falling or showing unusual volatility.</p>
        <dl className="studio-stat-grid"><div><dt>Tracked breadth</dt><dd>{percent(market?.breadth ?? null)}</dd><small>Within the covered research universe</small></div><div><dt>Volatility</dt><dd>{percent(p?.volatility ?? null)}</dd></div><div><dt>Trend</dt><dd>{p?.technicals?.trend ?? "Unavailable"}</dd></div></dl>
        <p className="studio-meta">Market conditions can change. A classification is not a trade signal.</p><Link href="/data-coverage" className="studio-link">Source coverage →</Link>
      </aside>
    </div>
    <div className="studio-grid" data-layout="equal">
      <section className="panel studio-card"><div className="studio-card-title"><h2>Sector comparison · 6M</h2><span className="studio-chip">Tracked sample</span></div>
        <p className="studio-meta">Simple mean of covered, aligned company price returns by sector, not sector ETF performance or a full-market measure.</p>
        {sectors.length ? <ul className="studio-sector-list">{sectors.map(row=><li key={row.sector}><span>{row.sector} <small className="muted">({row.count})</small></span><div className="studio-sector-track"><span data-negative={row.average<0} style={{width:(Math.abs(row.average)/max*100)+"%"}}/></div><strong className="studio-numeric" data-tone={row.average>0?"positive":row.average<0?"negative":undefined}>{percent(row.average)}</strong></li>)}</ul> : <p className="studio-empty">No comparable sector observations yet.</p>}
      </section>
      <section className="panel studio-card"><h2 className="font-semibold">Market indicators</h2><div className="studio-scroll" role="region" tabIndex={0} aria-label="Market indicators"><table className="data-table studio-indicators"><thead><tr><th scope="col">Indicator</th><th scope="col">Latest observation</th></tr></thead><tbody>{metrics.map(([label,value])=><tr key={label}><th scope="row">{label}</th><td className="studio-numeric">{value}</td></tr>)}</tbody></table></div><p className="studio-meta">{p?.asOf ?? "No session"} · {status} · {p?.source ?? "Source pending"}</p></section>
    </div>
  </div>;
}

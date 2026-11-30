"use client";

import { useState } from "react";

type SignalTab = "all" | "early" | "breakout" | "extended" | "reversal";

const tabs: { id: SignalTab; label: string }[] = [
  { id: "all", label: "All signals" },
  { id: "early", label: "Early momentum" },
  { id: "breakout", label: "Breakouts" },
  { id: "extended", label: "Overextended" },
  { id: "reversal", label: "Reversals" },
];

const stages = [
  { number: "01", title: "Unusual activity", detail: "Price or volume moves outside its normal range.", tone: "blue" },
  { number: "02", title: "Early momentum", detail: "Short-term price acceleration and relative volume agree.", tone: "green" },
  { number: "03", title: "Confirmed breakout", detail: "Price sustains the move above relevant levels with participation.", tone: "green" },
  { number: "04", title: "Overextended", detail: "Volatility, RSI or distance from VWAP signals elevated entry risk.", tone: "amber" },
  { number: "05", title: "Momentum reversal", detail: "Momentum weakens or price loses important intraday levels.", tone: "red" },
];

function StatusDot({ tone = "muted" }: { tone?: string }) {
  return <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-full ${tone === "green" ? "bg-emerald-500" : tone === "amber" ? "bg-amber-500" : tone === "red" ? "bg-rose-500" : tone === "blue" ? "bg-sky-500" : "bg-[var(--muted)]"}`} />;
}

export function MomentumRadar() {
  const [tab, setTab] = useState<SignalTab>("all");
  const [pushEnabled, setPushEnabled] = useState(false);
  const [minPrice, setMinPrice] = useState("1");
  const [minDollarVolume, setMinDollarVolume] = useState("500000");
  const [includeSmallCaps, setIncludeSmallCaps] = useState(true);

  return <div className="space-y-4">
    <section className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-500/10 text-sky-500">
            <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 17h3l3-8 4 11 3-7h5"/><path d="M17 5h4v4"/></svg>
          </div>
          <div>
            <h2 className="font-semibold">Market-wide momentum scanner</h2>
            <p className="muted text-xs">Early detection across eligible US-listed equities</p>
          </div>
        </div>
        <span className="badge" data-status="unavailable"><StatusDot/> Scanner connection pending</span>
      </div>
      <div className="grid grid-cols-2 gap-px bg-[var(--line)] sm:grid-cols-4">
        {[
          ["Universe", "All US listings", "NYSE · Nasdaq · NYSE American"],
          ["Alert timing", "Early momentum", "Before major daily moves"],
          ["Risk profile", "Balanced", "Liquidity and volatility filters"],
          ["Detection", "Multi-timeframe", "1m · 5m · 15m · 1h"],
        ].map(([label, value, detail]) => <div key={label} className="bg-[var(--panel)] p-3 sm:p-4">
          <p className="muted text-xs">{label}</p>
          <p className="mt-1 font-semibold text-sm">{value}</p>
          <p className="muted mt-1 text-[11px]">{detail}</p>
        </div>)}
      </div>
      <div className="flex flex-wrap items-start gap-3 bg-sky-500/5 p-4">
        <StatusDot tone="blue"/>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Live signal feed is not connected yet</p>
          <p className="muted mt-1 text-xs leading-relaxed">This page is ready for the scanner. It will only show ranked signals after the real-time market stream, historical baselines and alert service are connected. No sample stocks or simulated live prices are shown as real opportunities.</p>
        </div>
      </div>
    </section>

    <section className="panel p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold">Detected opportunities</h2>
          <p className="muted mt-1 text-xs">Ranked by momentum quality, acceleration and participation.</p>
        </div>
        <span className="muted text-xs">0 verified signals</span>
      </div>
      <div className="mt-3 flex gap-1 overflow-x-auto border-b border-[var(--line)]" role="tablist" aria-label="Momentum signal filters">
        {tabs.map(item => <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)} className={`whitespace-nowrap border-b-2 px-3 py-2 text-xs font-medium ${tab === item.id ? "border-[var(--accent)] text-[var(--ink)]" : "border-transparent muted"}`}>{item.label}</button>)}
      </div>
      <div className="flex min-h-48 flex-col items-center justify-center py-8 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface)]">
          <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2M3 12h2m14 0h2"/></svg>
        </div>
        <p className="font-medium text-sm">Waiting for verified market signals</p>
        <p className="muted mt-1 max-w-md text-xs">{tab === "all" ? "When the scanner is connected, qualifying stocks will appear here with their momentum score, relative volume, timeframe returns and risk checks." : `No ${tabs.find(item => item.id === tab)?.label.toLowerCase()} are available until live scanning is enabled.`}</p>
      </div>
    </section>

    <div className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
      <section className="panel p-4">
        <h2 className="font-semibold">Signal lifecycle</h2>
        <p className="muted mt-1 text-xs">How a stock moves through the detection engine.</p>
        <div className="mt-4 space-y-0">
          {stages.map((stage, index) => <div key={stage.number} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold ${stage.tone === "green" ? "bg-emerald-500/10 text-emerald-500" : stage.tone === "amber" ? "bg-amber-500/10 text-amber-500" : stage.tone === "red" ? "bg-rose-500/10 text-rose-500" : "bg-sky-500/10 text-sky-500"}`}>{stage.number}</span>
              {index < stages.length - 1 && <span className="my-1 min-h-5 w-px flex-1 bg-[var(--line)]"/>}
            </div>
            <div className="pb-4">
              <p className="text-sm font-medium">{stage.title}</p>
              <p className="muted mt-1 text-xs leading-relaxed">{stage.detail}</p>
            </div>
          </div>)}
        </div>
      </section>

      <section className="panel p-4">
        <h2 className="font-semibold">Scanner preferences</h2>
        <p className="muted mt-1 text-xs">Recommended starting configuration.</p>
        <div className="mt-4 space-y-4">
          <label className="flex items-center justify-between gap-3 text-sm">
            <span><span className="block font-medium">Include small caps</span><span className="muted text-xs">Keep speculative names, apply liquidity checks</span></span>
            <input type="checkbox" checked={includeSmallCaps} onChange={event => setIncludeSmallCaps(event.target.checked)} className="h-4 w-4 accent-[var(--accent)]"/>
          </label>
          <label className="block text-sm">
            <span className="font-medium">Minimum share price</span>
            <select className="control mt-1 w-full" value={minPrice} onChange={event => setMinPrice(event.target.value)}>
              <option value="1">$1.00</option><option value="2">$2.00</option><option value="5">$5.00</option><option value="10">$10.00</option>
            </select>
          </label>
          <label className="block text-sm">
            <span className="font-medium">Minimum average daily dollar volume</span>
            <select className="control mt-1 w-full" value={minDollarVolume} onChange={event => setMinDollarVolume(event.target.value)}>
              <option value="250000">$250,000</option><option value="500000">$500,000</option><option value="1000000">$1 million</option><option value="5000000">$5 million</option>
            </select>
          </label>
          <div className="rounded-lg bg-[var(--surface)] p-3">
            <p className="text-xs font-medium">Alert policy</p>
            <p className="muted mt-1 text-xs">Notify on early momentum, then again only on confirmed breakout or material reversal. Suppress duplicate alerts.</p>
          </div>
          <label className="flex items-center justify-between gap-3 text-sm">
            <span><span className="block font-medium">Browser notifications</span><span className="muted text-xs">Permission and push subscription setup pending</span></span>
            <input type="checkbox" checked={pushEnabled} onChange={event => setPushEnabled(event.target.checked)} className="h-4 w-4 accent-[var(--accent)]" disabled/>
          </label>
          <p className="muted text-[11px]">Preferences shown here are a UI preview. They are not saved to your account until the settings API is connected.</p>
        </div>
      </section>
    </div>

    <section className="panel p-4">
      <h2 className="font-semibold">What each signal measures</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[
          ["Price acceleration", "1m, 5m, 15m and 1h returns, plus change in momentum."],
          ["Relative volume", "Current volume versus the stock's normal volume at the same time of day."],
          ["VWAP and trend", "Price location, VWAP reclaim or loss, and breakout persistence."],
          ["Volatility", "ATR-normalised movement, spread and abnormal price gaps."],
          ["Momentum exhaustion", "RSI, extension from VWAP and fading volume."],
          ["Catalyst checks", "News, SEC filings, dilution, halts and corporate actions."],
        ].map(([title, detail]) => <div key={title} className="rounded-lg bg-[var(--surface)] p-3">
          <p className="text-sm font-medium">{title}</p>
          <p className="muted mt-1 text-xs leading-relaxed">{detail}</p>
        </div>)}
      </div>
    </section>
  </div>;
}

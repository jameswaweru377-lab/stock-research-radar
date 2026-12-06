"use client";

import { useCallback, useEffect, useState } from "react";
import type { StoredOutcome } from "../lib/market/momentum-outcomes.server";
import type { ScanStatus } from "../lib/market/momentum-scan-status.server";
import {StrategyCalibration} from "./strategy-calibration";
import {validResearchSummary,type ResearchSummary} from "../lib/market/momentum-research";
import {MomentumValidation} from "./momentum-validation";
import {PATTERN_NAMES,type PatternId} from "../lib/market/classical-patterns";
import { PaperMomentumMonitor } from "./paper-momentum-monitor";

type SignalTab = "all" | "early" | "breakout" | "extended" | "reversal";
type SignalStage = "unusual-activity" | "early-momentum" | "confirmed-breakout" | "overextended" | "momentum-reversal";
type Signal = {
  symbol: string; stage: SignalStage; score: number; asOf: string;
  features: Record<string, unknown>; riskFlags: string[];
  firstSeenAt: string; lastSeenAt: string; lastAlertedStage: string | null; lastAlertedAt: string | null;
};
type SignalEvent = {
  id: string; symbol: string; previousStage: SignalStage | null; stage: SignalStage;
  score: number; asOf: string; alertEligible: boolean; createdAt: string;
};
type Feed = {
  status: "loading" | "ready" | "unavailable"; sessionDate: string | null;
  researchSummary:ResearchSummary[]; researchStatus:"ready"|"unavailable"|"loading"; outcomes: StoredOutcome[]; outcomeReadStatus: "ready" | "unavailable" | "loading"; scan: ScanStatus | null; scanStoreStatus: "ready" | "unavailable" | "loading"; scanOverdue: boolean; marketOpen: boolean; signals: Signal[]; events: SignalEvent[]; reason: string | null; refreshAfterSeconds: number;
};
type FeedProbe = { status: string; latestBarAt: string | null; ageSeconds: number | null };
type FeedHealth = { status: "ready" | "not-configured" | "unavailable"; checkedAt?: string; iex?: FeedProbe; sip?: FeedProbe; corporateActions?: FeedProbe; reason?: string };
const tabs: { id: SignalTab; label: string }[] = [
  { id: "all", label: "All signals" }, { id: "early", label: "Early momentum" },
  { id: "breakout", label: "Breakouts" }, { id: "extended", label: "Overextended" },
  { id: "reversal", label: "Reversals" },
];
const stages = [
  { number: "01", title: "Unusual activity", detail: "Price or volume moves outside its normal range.", tone: "blue" },
  { number: "02", title: "Early momentum", detail: "Short-term price acceleration and relative volume agree.", tone: "green" },
  { number: "03", title: "Confirmed breakout", detail: "Price clears a recent intraday high with strong participation.", tone: "green" },
  { number: "04", title: "Overextended", detail: "Distance from VWAP or RSI indicates elevated entry risk.", tone: "amber" },
  { number: "05", title: "Momentum reversal", detail: "Short-term momentum weakens and price loses its VWAP.", tone: "red" },
];
const initialFeed: Feed = { status: "loading", sessionDate: null, researchSummary:[],researchStatus:"loading",outcomes: [], outcomeReadStatus: "loading", scan: null, scanStoreStatus: "loading", scanOverdue: false, marketOpen: false, signals: [], events: [], reason: null, refreshAfterSeconds: 60 };
const numeric = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? value : null;
const percent = (value: unknown) => {
  const number = numeric(value);
  return number === null ? "N/A" : (number >= 0 ? "+" : "") + (number * 100).toFixed(2) + "%";
};
const stageLabel = (stage: SignalStage) => ({
  "unusual-activity": "Unusual activity", "early-momentum": "Early momentum",
  "confirmed-breakout": "Confirmed breakout", overextended: "Overextended", "momentum-reversal": "Momentum reversal",
}[stage]);
const stageTone = (stage: SignalStage) => stage === "momentum-reversal" ? "red" : stage === "overextended" ? "amber" : stage === "unusual-activity" ? "blue" : "green";
function StatusDot({ tone = "muted" }: { tone?: string }) {
  const color = tone === "green" ? "bg-emerald-500" : tone === "amber" ? "bg-amber-500" : tone === "red" ? "bg-rose-500" : tone === "blue" ? "bg-sky-500" : "bg-[var(--muted)]";
  return <span aria-hidden="true" className={"inline-block h-2 w-2 rounded-full " + color} />;
}
function SignalRow({ signal }: { signal: Signal }) {
  const features = signal.features;
  const tone = stageTone(signal.stage);
  const technical=features.technicalSignal as {stage?:string;direction?:string;bullishScore?:number;bearishScore?:number;timeframes?:{daily?:string}}|undefined;
  const context=features.sessionContext as {return2d?:number|null;return5d?:number|null;premarket?:{observedBars?:number;returnFromFirstTrade?:number|null;volume?:number}|null}|undefined;
  const patterns=(features.patternContext as {patterns?:{id:PatternId;minutes:number;direction:string}[]}|undefined)?.patterns;
  return <article className="grid gap-3 border-b border-[var(--line)] py-3 last:border-0 sm:grid-cols-[minmax(130px,1.1fr)_minmax(105px,.8fr)_minmax(180px,1.5fr)_minmax(130px,1fr)] sm:items-center">
    <div className="min-w-0">
      <div className="flex items-center gap-2">
        <span className="font-semibold">{signal.symbol}</span>
        <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold" data-status={tone}>{stageLabel(signal.stage)}</span>
      </div>
      <p className="muted mt-1 text-[11px]">Updated {new Date(signal.asOf).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
    </div>
    <div>
      <p className="text-sm font-semibold tabular-nums">{signal.score.toFixed(1)}<span className="muted text-xs"> / 100</span></p>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--surface)]">
        <span className="block h-full rounded-full bg-[var(--accent)]" style={{ width: Math.max(0, Math.min(100, signal.score)) + "%" }}/>
      </div>
    </div>
    <div className="grid grid-cols-3 gap-2 text-xs">
      <div><p className="muted text-[10px]">5 min</p><p className="font-medium tabular-nums">{percent(features.return5m)}</p></div>
      <div><p className="muted text-[10px]">Relative vol.</p><p className="font-medium tabular-nums">{numeric(features.relativeVolume)?.toFixed(2) ?? "N/A"}x</p></div>
      <div><p className="muted text-[10px]">VWAP distance</p><p className="font-medium tabular-nums">{percent(features.distanceFromVwap)}</p></div>
    </div>
    <div className="flex flex-wrap gap-1">
      {signal.riskFlags.length ? signal.riskFlags.map(flag => <span key={flag} className="rounded-md bg-amber-500/10 px-2 py-1 text-[10px] text-amber-600">{flag.replaceAll("-", " ")}</span>) : <span className="muted text-[11px]">No supplied risk flags</span>}
    </div>
    {technical&&typeof technical.stage==="string"&&<p className="sm:col-span-4 muted text-[11px]">Experimental technical evidence: {technical.direction??"neutral"} · {technical.stage} · bullish {numeric(technical.bullishScore)??"N/A"}/100 · bearish {numeric(technical.bearishScore)??"N/A"}/100 · daily {technical.timeframes?.daily??"unknown"} (advisory, as of scan)</p>}
    {(context||Array.isArray(patterns))&&<div className="sm:col-span-4 muted text-[11px] flex flex-wrap gap-x-3 gap-y-1">
      {context&&<><span>2-session {percent(context.return2d)}</span><span>5-session {percent(context.return5d)}</span><span>Premarket IEX {context.premarket?percent(context.premarket.returnFromFirstTrade)+" · "+context.premarket.observedBars+" observed bars":"unavailable"}</span></>}
      {Array.isArray(patterns)&&patterns.filter(p=>p&&typeof p.id==="string"&&Object.hasOwn(PATTERN_NAMES,p.id)&&[1,5].includes(p.minutes)).map((p,i)=><span key={i}>{PATTERN_NAMES[p.id]} · {p.minutes}m (as of scan)</span>)}
    </div>}
  </article>;
}
export function MomentumRadar() {
  const [technicalDirection,setTechnicalDirection]=useState("all"),[technicalStage,setTechnicalStage]=useState("all");
  const [tab, setTab] = useState<SignalTab>("all");
  const [feed, setFeed] = useState<Feed>(initialFeed);
  const [feedHealth, setFeedHealth] = useState<FeedHealth | null>(null);
  const [checkingFeed, setCheckingFeed] = useState(false);
  const checkFeed = useCallback(async () => {
    setCheckingFeed(true);
    try {
      const response = await fetch("/api/momentum-radar/feed-health", { method: "GET", cache: "no-store", credentials: "same-origin", headers: { Accept: "application/json" } });
      const payload: unknown = await response.json();
      if (!response.ok || typeof payload !== "object" || payload === null || Array.isArray(payload) ||
          !("status" in payload) || !["ready", "not-configured", "unavailable"].includes(String((payload as Record<string, unknown>).status))) {
        setFeedHealth({ status: "unavailable", reason: "The deployed server feed diagnostic is not available." });
      } else {
        setFeedHealth(payload as FeedHealth);
      }
    } catch {
      setFeedHealth({ status: "unavailable", reason: "The deployed server feed diagnostic is not available." });
    } finally {
      setCheckingFeed(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void checkFeed(); }, 0);
    return () => window.clearTimeout(timer);
  }, [checkFeed]);

  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = (seconds: number) => {
      if (disposed || document.visibilityState !== "visible") return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(load, Math.max(10, Math.min(300, seconds)) * 1000);
    };
    const load = async () => {
      if (disposed || document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/api/momentum-radar", { method: "GET", cache: "no-store", credentials: "same-origin", headers: { Accept: "application/json" } });
        const payload: unknown = await response.json();
        if (!response.ok || typeof payload !== "object" || payload === null || Array.isArray(payload) ||
            (payload as Record<string, unknown>).status !== "ready" ||
            !Array.isArray((payload as Record<string, unknown>).signals) || !Array.isArray((payload as Record<string, unknown>).events)) {
          const reason = typeof payload === "object" && payload !== null && "reason" in payload && typeof (payload as { reason?: unknown }).reason === "string"
            ? (payload as { reason: string }).reason : "The private signal store could not be reached.";
          if (!disposed) setFeed({ ...initialFeed, status: "unavailable", reason });
          schedule(60);
          return;
        }
        const data = payload as Record<string, unknown>;
        if (!disposed) setFeed({
          status: "ready", sessionDate: typeof data.sessionDate === "string" ? data.sessionDate : null,
          researchSummary:validResearchSummary(data.researchSummary)?data.researchSummary:[],researchStatus:data.researchStatus==="ready"&&validResearchSummary(data.researchSummary)?"ready":"unavailable", signals: data.signals as Signal[], events: data.events as SignalEvent[], outcomes: Array.isArray(data.outcomes) ? data.outcomes as StoredOutcome[] : [], outcomeReadStatus: data.outcomeReadStatus === "ready" ? "ready" : "unavailable", reason: null, scan: (data.scan ?? null) as ScanStatus | null, scanStoreStatus: data.scanStoreStatus === "ready" ? "ready" : "unavailable", marketOpen: data.marketOpen === true, scanOverdue: data.scanOverdue === true,
          refreshAfterSeconds: typeof data.refreshAfterSeconds === "number" ? data.refreshAfterSeconds : 60,
        });
        schedule(typeof data.refreshAfterSeconds === "number" ? data.refreshAfterSeconds : 60);
      } catch {
        if (!disposed) setFeed({ ...initialFeed, status: "unavailable", reason: "The private signal store could not be reached." });
        schedule(60);
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        if (timer) clearTimeout(timer);
        timer = null;
      } else {
        void load();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    void load();
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  const filtered = feed.signals.filter(signal =>
    tab === "all" ||
    (tab === "early" && (signal.stage === "unusual-activity" || signal.stage === "early-momentum")) ||
    (tab === "breakout" && signal.stage === "confirmed-breakout") ||
    (tab === "extended" && signal.stage === "overextended") ||
    (tab === "reversal" && signal.stage === "momentum-reversal")
  );
  const technicalFiltered=filtered.filter(signal=>{const evidence=signal.features.technicalSignal as {direction?:string;stage?:string}|undefined;return (technicalDirection==="all"||evidence?.direction===technicalDirection)&&(technicalStage==="all"||evidence?.stage===technicalStage);});
  const outcomes = new Map(feed.outcomes.map(o => [o.id,o]));
  const alertEvents = feed.events.filter(event => event.alertEligible);
  const scan = feed.scan;
  const scanStale = feed.scanOverdue;
  const scanLabel = feed.scanStoreStatus === "loading" ? "Loading scan status" : feed.scanStoreStatus === "unavailable" ? "Scan status unavailable" : !scan ? "Waiting for first recorded scan" : scanStale ? "Scheduled scan overdue" : scan.status === "running" ? "Scan in progress" : scan.status === "completed" ? "Last scan completed" : scan.status === "partial" ? "Last scan partially completed" : "Last scan unavailable";
  const connectionLabel = feed.status === "loading" ? "Loading stored signals" :
    feed.status === "unavailable" ? "Storage unavailable" : scanLabel;
  const connectionTone = feed.status === "ready" ? scan?.status === "completed" && !scanStale ? "green" : "amber" : "muted";
  return <div className="space-y-4">
    <PaperMomentumMonitor onStoredFilter={setTab}/>
    <details className="panel overflow-hidden"><summary className="cursor-pointer font-semibold text-sm">Market-wide scanner · {connectionLabel}</summary><section id="momentum-scan" className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-500/10 text-sky-500">
            <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 17h3l3-8 4 11 3-7h5"/><path d="M17 5h4v4"/></svg>
          </div>
          <div>
            <h2 className="font-semibold">Market-wide stored-signal scanner</h2>
            <p className="muted text-xs">Bounded IEX discovery, every 15 minutes during regular trading</p>
          </div>
        </div>
        <span className="badge" data-status={connectionTone}><StatusDot tone={connectionTone}/>{connectionLabel}</span>
      </div>
      <div className="grid grid-cols-2 gap-px bg-[var(--line)] sm:grid-cols-4">
        {[
          ["Discovery coverage", scan ? scan.requested.toLocaleString() + " / " + scan.universe.toLocaleString() : "Awaiting scan", "Eligible directory; free IEX venue"],
          ["Fresh bars", scan ? scan.fresh.toLocaleString()+" / "+scan.requested.toLocaleString() : "N/A", "Recent completed IEX bars; not full market coverage"],
          ["Candidates assessed", scan ? scan.assessed + " / " + scan.candidates : "N/A", "Up to 50 screened; 12 assessed"],
          ["Signals stored", scan ? scan.stored + " / " + scan.detected : "N/A", "Detected in last scan"],
        ].map(([label, value, detail]) => <div key={label} className="bg-[var(--panel)] p-3 sm:p-4">
          <p className="muted text-xs">{label}</p><p className="mt-1 font-semibold text-sm">{value}</p><p className="muted mt-1 text-[11px]">{detail}</p>
        </div>)}
      </div>
      <div className="flex flex-wrap items-start gap-3 bg-sky-500/5 p-4">
        <StatusDot tone={scan && !scanStale && scan.status === "completed" ? "green" : "amber"}/>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{feed.status === "ready" && feed.signals.length ? feed.signals.length + " persisted signals from " + (feed.sessionDate ?? "the latest session") : feed.status === "ready" ? scanLabel : feed.status === "loading" ? "Loading the latest persisted signal state" : "Cannot load persisted momentum signals"}</p>
          <p className="muted mt-1 text-xs leading-relaxed">{feed.status === "unavailable" ? feed.reason : "The scheduled scanner checks the supported active US common-equity directory in bounded IEX batches every 15 minutes, screens up to 50 candidates and fully assesses up to 12. IEX is a single-venue feed, not consolidated US volume. The faster top-25 mover monitor above is separate and uses the consolidated SIP ranking when available. No orders are placed."}</p>
          <p className="muted mt-1 text-xs">{scanLabel}{scan ? " · Last slot " + new Date(scan.slot).toLocaleString() + (scan.completedAt ? " · Completed " + new Date(scan.completedAt).toLocaleTimeString() : "") : ""}{feed.status === "ready" && !feed.marketOpen ? " · Regular session closed" : ""}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-[var(--line)] p-4">
        <button type="button" onClick={() => void checkFeed()} disabled={checkingFeed} className="rounded-lg border border-[var(--line)] px-3 py-2 text-xs font-medium disabled:opacity-50">
          {checkingFeed ? "Checking server feed..." : "Check Alpaca feed access"}
        </button>
        <p className="muted min-w-0 flex-1 text-xs">
          {feedHealth?.status === "ready"
            ? "Production server · IEX: " + (feedHealth.iex?.status ?? "unknown") + " · SIP: " + (feedHealth.sip?.status ?? "unknown") + " · Corporate actions: " + (feedHealth.corporateActions?.status ?? "unknown") + (feedHealth.iex?.ageSeconds !== null && feedHealth.iex?.ageSeconds !== undefined ? " · IEX bar age " + Math.floor(feedHealth.iex.ageSeconds / 60) + "m" : "")
            : feedHealth?.status === "not-configured"
              ? "Alpaca API credentials are not configured on the deployed server."
              : feedHealth?.status === "unavailable"
                ? feedHealth.reason ?? "Feed diagnostic unavailable."
                : "Checks the Alpaca credentials configured on the production server. It does not expose API keys or change subscriptions."}
        </p>
      </div>
    </section></details>

    <section id="stored-opportunities" className="panel p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="font-semibold">Detected opportunities</h2><p className="muted mt-1 text-xs">Stored observations, not live orders. Check each timestamp and session date before interpreting a signal.</p></div>
        <span className="muted text-xs">{feed.status === "ready" ? technicalFiltered.length + " signals" : "Signal data unavailable"}</span>
      </div>
      <div className="mt-3 flex gap-1 overflow-x-auto border-b border-[var(--line)]" role="tablist" aria-label="Momentum signal filters">
        {tabs.map(item => <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)} className={"whitespace-nowrap border-b-2 px-3 py-2 text-xs font-medium " + (tab === item.id ? "border-[var(--accent)] text-[var(--ink)]" : "border-transparent muted")}>{item.label}</button>)}
      </div>
      {feed.signals.some(signal=>signal.features.technicalSignal)&&<div className="mt-2 flex flex-wrap gap-3 text-xs"><label>Technical direction <select value={technicalDirection} onChange={e=>setTechnicalDirection(e.target.value)}>{["all","bullish","bearish"].map(v=><option key={v}>{v}</option>)}</select></label><label>Technical stage <select value={technicalStage} onChange={e=>setTechnicalStage(e.target.value)}>{["all","early","developing","confirmed","strong"].map(v=><option key={v}>{v}</option>)}</select></label></div>}
      {feed.status === "ready" && technicalFiltered.length > 0 ? <div>
        {technicalFiltered.map(signal => <SignalRow key={signal.symbol} signal={signal}/>)}
      </div> : <div className="flex min-h-40 flex-col items-center justify-center py-8 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface)]">
          <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2M3 12h2m14 0h2"/></svg>
        </div>
        <p className="font-medium text-sm">{feed.status === "loading" ? "Loading persisted signals" : feed.status === "unavailable" ? "Signal storage unavailable" : feed.signals.length?"No signals match selected filters":"No signals recorded for this session"}</p>
        <p className="muted mt-1 max-w-md text-xs">{feed.status === "unavailable" ? feed.reason : feed.status === "loading" ? "The page is checking the private signal store." : "No qualifying signal is currently stored. Check the last scan status above to distinguish a completed scan from missing or partial data."}</p>
      </div>}
    </section>

    <StrategyCalibration rows={feed.researchSummary} status={feed.researchStatus}/>
    <MomentumValidation events={feed.events} outcomes={feed.outcomes} ready={feed.outcomeReadStatus==="ready"}/>
    <details className="panel p-4">
      <summary className="cursor-pointer font-semibold text-sm">Historical validation · experimental signals</summary>
      <p className="muted mt-2 text-xs">20 fixed US stocks, Nov 9 to Dec 2, 2026; 17 sessions, 123,520 IEX minute bars. Ten later sessions evaluated against 74,400 delayed consolidated SIP bars. No future data used to score signals.</p>
      <p className="mt-2 text-sm">Assessment coverage: 1,299 / 1,428 → 1,428 / 1,428 in the fixed cohort.</p>
      <p className="muted mt-2 text-xs">At 15 minutes: 6 of 13 unusual/early observations increased; 1 of 6 reversals decreased, 1 flat; 22 of 34 overextended observations decreased. No confirmed breakouts were observed. This is a small descriptive sample, not a win rate or validated trading strategy. Formulas remain unchanged.</p>
    </details>

    <div className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
      <section className="panel p-4">
        <h2 className="font-semibold">Signal lifecycle</h2><p className="muted mt-1 text-xs">Each distinct stage transition is stored once per symbol and session.</p>
        <div className="mt-4 space-y-0">
          {stages.map((stage, index) => <div key={stage.number} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span className={"flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold " + (stage.tone === "green" ? "bg-emerald-500/10 text-emerald-500" : stage.tone === "amber" ? "bg-amber-500/10 text-amber-500" : stage.tone === "red" ? "bg-rose-500/10 text-rose-500" : "bg-sky-500/10 text-sky-500")}>{stage.number}</span>
              {index < stages.length - 1 && <span className="my-1 min-h-5 w-px flex-1 bg-[var(--line)]"/>}
            </div>
            <div className="pb-4"><p className="text-sm font-medium">{stage.title}</p><p className="muted mt-1 text-xs leading-relaxed">{stage.detail}</p></div>
          </div>)}
        </div>
      </section>

      <section className="panel p-4">
        <div className="flex items-center justify-between gap-2">
          <div><h2 className="font-semibold">Recent signal transitions</h2><p className="muted mt-1 text-xs">Duplicate transitions are suppressed within each session. Delayed consolidated 5- and 15-minute marks measure price movement after recording, not executions.</p></div>
          <span className="muted text-xs">{alertEvents.length} alert-eligible</span>
        </div>
        {feed.status === "ready" && feed.events.length ? <div className="mt-3 space-y-3">
          {feed.events.slice(0, 8).map(event => {const outcome=outcomes.get(event.id);return <div key={event.id} className="flex items-start justify-between gap-3 border-b border-[var(--line)] pb-2 last:border-0">
            <div className="min-w-0">
              <p className="text-sm font-medium">{event.symbol} <span className="muted font-normal">· {event.previousStage ? stageLabel(event.previousStage) : "New signal"} to {stageLabel(event.stage)}</span></p>
              <p className="muted mt-1 text-[11px]">{new Date(event.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · Score {event.score.toFixed(1)}</p>
              <p className="muted mt-1 text-[11px]">{feed.outcomeReadStatus !== "ready" ? "Outcome data unavailable" : outcome ? "Delayed SIP · 5m " + percent(outcome.mark5) + " · 15m " + percent(outcome.mark15) : "Awaiting delayed outcome (at least 32 min)"}</p>
            </div>
            <span className={"shrink-0 rounded px-2 py-1 text-[10px] " + (event.alertEligible ? "bg-emerald-500/10 text-emerald-600" : "bg-[var(--surface)] muted")}>{event.alertEligible ? "Alert eligible" : "Recorded"}</span>
          </div>})}
        </div> : <p className="muted mt-4 text-xs">No stage transitions have been stored yet.</p>}
        <div className="mt-4 rounded-lg bg-[var(--surface)] p-3">
          <p className="text-xs font-medium">Notification status</p>
          <p className="muted mt-1 text-xs">The database now identifies unique alert-eligible transitions. Browser push delivery is a separate step and is not enabled by this storage migration.</p>
        </div>
        <div className="mt-3 rounded-lg bg-[var(--surface)] p-3">
          <p className="text-xs font-medium">Refresh policy</p>
          <p className="muted mt-1 text-xs">Checks every {feed.refreshAfterSeconds} seconds while this page is visible. Polling slows when the US market is closed and pauses when the tab is hidden.</p>
        </div>
      </section>
    </div>
  </div>;
}

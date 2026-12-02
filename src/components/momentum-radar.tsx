"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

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
type ScannerStatus = {
  status: "live" | "unavailable"; feed: "IEX"; universeCount: number; freshPriceCount: number;
  candidateCount: number; freshBarsCount: number; baselineReadyCount: number; assessedCount: number;
  skippedCount: number; detectedCount: number; storedCount: number; lastRunAt: string; reason: string | null;
};
type Feed = {
  status: "loading" | "ready" | "unavailable"; sessionDate: string | null;
  signals: Signal[]; events: SignalEvent[]; scanner: ScannerStatus | null;
  reason: string | null; refreshAfterSeconds: number;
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
const initialFeed: Feed = { status: "loading", sessionDate: null, signals: [], events: [], scanner: null, reason: null, refreshAfterSeconds: 60 };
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
  </article>;
}
export function MomentumRadar() {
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
          signals: data.signals as Signal[], events: data.events as SignalEvent[],
          scanner: typeof data.scanner === "object" && data.scanner !== null ? data.scanner as ScannerStatus : null,
          reason: null, refreshAfterSeconds: typeof data.refreshAfterSeconds === "number" ? data.refreshAfterSeconds : 60,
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
  const alertEvents = feed.events.filter(event => event.alertEligible);
  const scannerAge = feed.scanner ? (Date.now() - Date.parse(feed.scanner.lastRunAt)) / 1000 : Infinity;
  const scannerLive = Boolean(feed.scanner?.status === "live" && scannerAge >= -30 && scannerAge <= 180);
  const connectionLabel = feed.status === "loading" ? "Loading stored signals" :
    feed.status === "unavailable" ? "Storage unavailable" :
      scannerLive ? "Live IEX ingestion" :
        feed.scanner?.status === "unavailable" ? "Ingestion needs attention" : "Waiting for live ingestion";
  const connectionTone = feed.status === "ready" ? scannerLive ? "green" : "amber" : "muted";

  return <div className="space-y-4">
    {feed.scanner && <section className="panel flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4" aria-label="Momentum ingestion status">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <StatusDot tone={scannerLive ? "green" : "amber"}/>
          <strong className="text-sm">{scannerLive ? "Live market ingestion" : "Last ingestion needs attention"}</strong>
          <span className="muted text-xs">IEX feed · Updated {new Date(feed.scanner.lastRunAt).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit",second:"2-digit"})}</span>
        </div>
        <p className="muted mt-1 text-xs">{feed.scanner.freshPriceCount.toLocaleString("en-US")} fresh prices from {feed.scanner.universeCount.toLocaleString("en-US")} eligible stocks · {feed.scanner.candidateCount.toLocaleString("en-US")} candidates · {feed.scanner.assessedCount.toLocaleString("en-US")} assessed · {feed.scanner.storedCount.toLocaleString("en-US")} signals stored</p>
        {feed.scanner.reason && <p className="mt-1 text-xs text-amber-600">{feed.scanner.reason}</p>}
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-right text-xs sm:grid-cols-3">
        <span><strong>{feed.scanner.freshBarsCount}</strong><span className="muted"> fresh bar sets</span></span>
        <span><strong>{feed.scanner.baselineReadyCount}</strong><span className="muted"> baselines</span></span>
        <span><strong>{feed.scanner.detectedCount}</strong><span className="muted"> signals</span></span>
      </div>
    </section>}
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
        <div className="flex items-center gap-3"><Link href="/market-movers" className="text-xs font-semibold text-[var(--accent)] no-underline hover:underline">Daily Top Gainers →</Link><span className="badge" data-status={connectionTone}><StatusDot tone={connectionTone}/>{connectionLabel}</span></div>
      </div>
      <div className="grid grid-cols-2 gap-px bg-[var(--line)] sm:grid-cols-4">
        {[
          ["Signal universe", "US equities", "Full IEX universe, high-activity candidates"],
          ["Signal stages", "5 stages", "Unusual activity to reversal"],
          ["Detection windows", "1m to 1h", "Live one-minute bars and historical baselines"],
          ["Persistence", "60 days", "Stage history and deduplication"],
        ].map(([label, value, detail]) => <div key={label} className="bg-[var(--panel)] p-3 sm:p-4">
          <p className="muted text-xs">{label}</p><p className="mt-1 font-semibold text-sm">{value}</p><p className="muted mt-1 text-[11px]">{detail}</p>
        </div>)}
      </div>
      <div className="flex flex-wrap items-start gap-3 bg-sky-500/5 p-4">
        <StatusDot tone={feed.status === "ready" ? "green" : "blue"}/>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{feed.status === "ready" && feed.signals.length ? feed.signals.length + " persisted signals from " + (feed.sessionDate ?? "the latest session") : feed.status === "ready" ? "Signal storage is ready. Live ingestion is the remaining connection." : feed.status === "loading" ? "Loading the latest persisted signal state" : "Cannot load persisted momentum signals"}</p>
          <p className="muted mt-1 text-xs leading-relaxed">{feed.status === "unavailable" ? feed.reason : "The detection engine, signal history and transition deduplication are implemented. The market-wide live data ingestion worker is not connected yet. No sample stocks or simulated live prices are presented as real opportunities."}</p>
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
    </section>

    <section className="panel p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="font-semibold">Detected opportunities</h2><p className="muted mt-1 text-xs">Ranked by momentum score, acceleration and participation.</p></div>
        <span className="muted text-xs">{feed.status === "ready" ? filtered.length + " signals" : "Signal data unavailable"}</span>
      </div>
      <div className="mt-3 flex gap-1 overflow-x-auto border-b border-[var(--line)]" role="tablist" aria-label="Momentum signal filters">
        {tabs.map(item => <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)} className={"whitespace-nowrap border-b-2 px-3 py-2 text-xs font-medium " + (tab === item.id ? "border-[var(--accent)] text-[var(--ink)]" : "border-transparent muted")}>{item.label}</button>)}
      </div>
      {feed.status === "ready" && filtered.length > 0 ? <div>
        {filtered.map(signal => <SignalRow key={signal.symbol} signal={signal}/>)}
      </div> : <div className="flex min-h-40 flex-col items-center justify-center py-8 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface)]">
          <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2M3 12h2m14 0h2"/></svg>
        </div>
        <p className="font-medium text-sm">{feed.status === "loading" ? "Loading persisted signals" : feed.status === "unavailable" ? "Signal storage unavailable" : "No signals recorded for this session"}</p>
        <p className="muted mt-1 max-w-md text-xs">{feed.status === "unavailable" ? feed.reason : feed.status === "loading" ? "The page is checking the private signal store." : "This is an empty, verified state. The live market-wide ingestion worker still needs to supply real one-minute market data."}</p>
      </div>}
    </section>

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
          <div><h2 className="font-semibold">Recent signal transitions</h2><p className="muted mt-1 text-xs">Duplicate transitions are suppressed within each session.</p></div>
          <span className="muted text-xs">{alertEvents.length} alert-eligible</span>
        </div>
        {feed.status === "ready" && feed.events.length ? <div className="mt-3 space-y-3">
          {feed.events.slice(0, 8).map(event => <div key={event.id} className="flex items-start justify-between gap-3 border-b border-[var(--line)] pb-2 last:border-0">
            <div className="min-w-0">
              <p className="text-sm font-medium">{event.symbol} <span className="muted font-normal">· {event.previousStage ? stageLabel(event.previousStage) : "New signal"} to {stageLabel(event.stage)}</span></p>
              <p className="muted mt-1 text-[11px]">{new Date(event.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · Score {event.score.toFixed(1)}</p>
            </div>
            <span className={"shrink-0 rounded px-2 py-1 text-[10px] " + (event.alertEligible ? "bg-emerald-500/10 text-emerald-600" : "bg-[var(--surface)] muted")}>{event.alertEligible ? "Alert eligible" : "Recorded"}</span>
          </div>)}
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

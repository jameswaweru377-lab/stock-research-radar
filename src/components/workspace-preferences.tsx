"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { LunaEventPanel } from "./luna-event-panel";
import { LunaScorecard } from "./luna-scorecard";
import { useNewsMonitor } from "./news-monitor";
import { themeKey } from "./theme";
import type { PeerVerificationRun } from "../lib/studio/types";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme","data-theme-preference"] });
  window.addEventListener("storage", onChange);
  return () => { observer.disconnect(); window.removeEventListener("storage", onChange); };
}
function getPreference() {
  try { const value = localStorage.getItem(themeKey); return value === "dark" || value === "system" ? value : "light"; }
  catch { return document.documentElement.dataset.theme === "dark" ? "dark" : "light"; }
}
function select(theme: "light"|"dark"|"system") {
    try { localStorage.setItem(themeKey,theme); } catch {}
    const root = document.documentElement;
    root.setAttribute("data-theme-preference",theme);
    root.setAttribute("data-theme",theme==="system" ? window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light" : theme);
  }
export function WorkspacePreferences() {
  const preference = useSyncExternalStore(subscribe,getPreference,()=>"light");
  return <><div className="studio-grid" data-layout="equal">
    <section className="panel studio-card"><h2 className="font-semibold">Personal display preferences</h2>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Preferred website theme">{(["light","dark","system"] as const).map(theme=><button key={theme} type="button" className={preference===theme?"action":"control"} aria-pressed={preference===theme} onClick={()=>select(theme)}>{theme==="light"?"Light":theme==="dark"?"Dark":"Use system"}</button>)}</div>
      <p className="studio-meta">Saved in this browser. System mode follows the device preference when the site opens.</p>
      <dl className="studio-stat-grid"><div><dt>Display currency</dt><dd>USD</dd><small>US stock prices</small></div><div><dt>Research news time</dt><dd>EAT</dd><small>Africa/Nairobi</small></div></dl>
      <Link className="studio-link" href="/portfolio">Open contribution calculator →</Link>
    </section>
    <section className="panel studio-card"><h2 className="font-semibold">Research &amp; safety controls</h2>
      <div className="studio-callout">Research and cash-funded, long-only paper simulation. Live execution disabled.</div>
      <p className="text-sm muted">Drawdown pause threshold: 15%. Reviews require human approval; losses may exceed the threshold. No broker connection exists.</p>
      <div className="flex flex-wrap gap-2"><Link href="/notifications" className="control">Notification preferences</Link><Link href="/data-coverage" className="control">Provider status</Link><Link href="/portfolio" className="control">Paper risk controls</Link></div>
    </section>
  </div><ResearchDiagnostics/></>;
}

function ResearchDiagnostics() {
  const monitor = useNewsMonitor();
  const [peerVerification, setPeerVerification] = useState<PeerVerificationRun>();
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/studio", { cache: "no-store", credentials: "same-origin", signal: controller.signal })
      .then(async response => { if (response.ok) { const snapshot = await response.json(); if (!controller.signal.aborted) setPeerVerification(snapshot.peerVerification); } })
      .catch(() => { /* Existing AI controls remain available if research evidence is unavailable. */ });
    return () => controller.abort();
  }, []);
  return <section aria-labelledby="ai-research-settings" className="studio-stack">
    <h2 id="ai-research-settings" className="font-semibold">AI &amp; research diagnostics</h2>
    <LunaEventPanel peerVerification={peerVerification} checkedAt={monitor.reading.checkedAt} active={monitor.enabled && monitor.reading.state === "ready"}/>
    <LunaScorecard/>
  </section>;
}

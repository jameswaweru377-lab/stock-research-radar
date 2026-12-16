"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LunaEventPanel } from "./luna-event-panel";
import { LunaScorecard } from "./luna-scorecard";
import { useNewsMonitor } from "./news-monitor";
import type { PeerVerificationRun } from "../lib/studio/types";

export function WorkspacePreferences() {
  return <><div className="studio-grid" data-layout="equal">
    <section className="panel studio-card"><h2 className="font-semibold">Money and time</h2>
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

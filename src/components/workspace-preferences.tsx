"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LunaEventPanel } from "./luna-event-panel";
import { LunaScorecard } from "./luna-scorecard";
import { useCurrency } from "./currency";
import { useNewsMonitor } from "./news-monitor";
import type { PeerVerificationRun } from "../lib/studio/types";

export function WorkspacePreferences() {
  const { currency, rate } = useCurrency();
  return <>
    <ul className="pref-cards">
      <li data-kind="shop"><h3>Money</h3><strong>{currency === "KES" ? "Shillings" : "US dollars"}</strong><p>{currency === "KES" ? rate ? `1 dollar is KSh ${rate.rate.toFixed(2)} today.` : "The shilling rate is unavailable, so prices stay in dollars." : "US stock prices, as traded."} Change it with the flag at the top.</p></li>
      <li data-kind="media"><h3>Time</h3><strong>Nairobi</strong><p>All times are East Africa Time. New York is named when it matters.</p></li>
      <li data-kind="good"><h3>Trading</h3><strong>Practice only</strong><p>Pretend cash, and you can only buy what it covers. No broker is connected and no real order can be sent.</p></li>
      <li data-kind="health"><h3>Safety stop</h3><strong>15% fall</strong><p>New practice buys pause there until you look again. Losses can still go past it.</p></li>
    </ul>
    <div className="d-row" style={{ gap: 8 }}><Link href="/news" className="d-btn" data-soft>News & usage</Link><Link href="/notifications" className="d-btn" data-soft>Choose your alerts</Link><Link href="/portfolio" className="d-btn" data-soft>Practice money limits</Link><Link href="/data-coverage" className="d-btn" data-soft>Is the data working?</Link></div>
    <details className="d-fold"><summary>AI and research checks</summary><ResearchDiagnostics/></details>
  </>;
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
    <h2 id="ai-research-settings" className="sr-only">AI and research checks</h2>
    <LunaEventPanel peerVerification={peerVerification} checkedAt={monitor.reading.checkedAt} active={monitor.enabled && monitor.reading.state === "ready"}/>
    <LunaScorecard/>
  </section>;
}

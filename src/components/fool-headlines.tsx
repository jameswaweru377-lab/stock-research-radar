"use client";
import { useEffect, useState } from "react";
import type { FoolFeed } from "../lib/studio/fool-rss";

export function FoolHeadlines() {
  const [feed, setFeed] = useState<FoolFeed | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let disabled = false;
    let busy = false;
    async function refresh() {
      if (disabled || busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const response = await fetch("/api/account/research/fool-rss", { method: "POST", credentials: "same-origin", cache: "no-store", signal: controller.signal });
        if (!response.ok) return;
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (data.status === "disabled") { disabled = true; setFeed(null); }
        else if (data.status === "ok" || data.status === "unavailable") setFeed(data);
      } catch { if (!controller.signal.aborted) setFeed(null); }
      finally { busy = false; }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 10 * 60_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, []);
  if (!feed) return null;
  return <section className="d-col" aria-labelledby="home-fool-rss">
    <div className="d-between"><h2 id="home-fool-rss" className="d-h2">Motley Fool headlines</h2><a className="d-link" href="https://www.fool.com/investing-news/" target="_blank" rel="noreferrer">Visit publisher</a></div>
    <p className="d-note">Independent commentary and analysis, separate from market news signals.</p>
    {feed.status !== "ok" ? <p className="d-note">Feed temporarily unavailable.</p> : feed.items.length === 0 ? <p className="d-note">No recent headlines in the feed.</p> : <ul className="d-col">{feed.items.slice(0, 6).map(item => <li key={item.url} className="d-block">
      <a className="d-link" href={item.url} target="_blank" rel="noreferrer">{item.headline}</a>
      <p className="d-note">The Motley Fool · {new Date(item.publishedAt).toLocaleString("en-GB", { timeZone: "Africa/Nairobi", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}{item.symbols.length ? " · " + item.symbols.join(", ") : ""}</p>
    </li>)}</ul>}
  </section>;
}

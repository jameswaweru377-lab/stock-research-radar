"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { everyLabel, manualBlock, nextRun, runSpecs } from "../lib/research-runs";
import type { TrackRecordRow, Verdict } from "../lib/track-record";

type Info = { state: "running" | "success" | "failed" | "none"; lastSuccessAt: string | null; lastRunAt: string | null };
type Status = { runs: Record<string, Info>; canRun: boolean };
type Toast = { kind: "error" | "ok"; text: string };
const kindOf = (v: Verdict) => (v === "supported" ? "good" : v === "weak" ? "shop" : v === "fell-back" ? "health" : "rest");
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function TrackRecordCards({ rows, labels }: { rows: TrackRecordRow[]; labels: Record<Verdict, string> }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [now, setNow] = useState<Date | null>(null);
  const [toasts, setToasts] = useState<Record<string, Toast>>({});
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/research/runs", { cache: "no-store" });
      if (r.ok) setStatus(await r.json());
    } catch { /* keep the last known status */ }
    setNow(new Date());
  }, []);
  useEffect(() => {
    let live = true;
    fetch("/api/research/runs", { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).catch(() => null).then(j => { if (live) { if (j) setStatus(j); setNow(new Date()); } });
    return () => { live = false; };
  }, []);
  const anyRunning = !!status && Object.values(status.runs).some(i => i.state === "running");
  useEffect(() => {
    if (!anyRunning) return;
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [anyRunning, load]);
  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);

  const say = (name: string, kind: Toast["kind"], text: string) => {
    clearTimeout(timers.current[name]);
    setToasts(t => ({ ...t, [name]: { kind, text } }));
    timers.current[name] = setTimeout(() => setToasts(t => Object.fromEntries(Object.entries(t).filter(([k]) => k !== name))), 5000);
  };
  const infoFor = (name: string) => { const w = runSpecs[name]?.workflow; return w ? status?.runs[w] : undefined; };
  const blockFor = (name: string) => {
    const last = infoFor(name)?.lastSuccessAt;
    return manualBlock(runSpecs[name], last ? new Date(last) : null, new Date());
  };

  async function run(name: string) {
    if (!status) return say(name, "error", "Still checking the run status. Try again in a moment.");
    const block = blockFor(name);
    if (block) return say(name, "error", block);
    if (!status.canRun) return say(name, "error", "Manual runs are not set up yet.");
    const other = Object.entries(runSpecs).find(([, s]) => s.workflow && status.runs[s.workflow]?.state === "running");
    if (other) return say(name, "error", "Another test is running now: " + other[0] + ". Try again when it finishes.");
    try {
      const r = await fetch("/api/research/runs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) return say(name, "error", body.error ?? "Could not start the run.");
      say(name, "ok", "Started. It can take a while.");
      setTimeout(load, 4000);
    } catch { say(name, "error", "Could not reach the site. Try again."); }
  }

  const latest = status && Object.entries(runSpecs).flatMap(([name, s]) => {
    const i = s.workflow ? status.runs[s.workflow] : undefined;
    return i && i.lastRunAt && (i.state === "success" || i.state === "failed") ? [{ name, at: i.lastRunAt, ok: i.state === "success" }] : [];
  }).sort((a, b) => b.at.localeCompare(a.at))[0];

  return <>
    {latest && <section className="d-block run-status" data-kind={latest.ok ? "good" : "health"} data-soft aria-label="Last run">
      <b>{latest.ok ? "Last run was successful" : "Last run failed"}</b><span>{latest.name} · {when(latest.at)}</span>
    </section>}
    <ul className="record-cards" aria-label="Test results">{rows.map(row => {
      const spec = runSpecs[row.name];
      const running = infoFor(row.name)?.state === "running";
      const block = now && !running ? blockFor(row.name) : null;
      const next = now && spec ? nextRun(spec, now) : null;
      const tag = running ? "Running now" : spec.every ? everyLabel(spec) + (next ? " · next " + next.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) : "") : "Not scheduled yet";
      const toast = toasts[row.name];
      return <li key={row.name} className="d-block run-card" data-kind={kindOf(row.verdict)} data-soft>
        <button type="button" className="run-btn" aria-label={"Run " + row.name + " now"} aria-disabled={!!block || running} title={block ?? "Run now"} onClick={() => run(row.name)}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" fill="currentColor"/></svg>
        </button>
        <span>{labels[row.verdict]}</span><small className="run-tag">{tag}</small><h2>{row.question}</h2><p>{row.result}</p>
        <dl><div><dt>Test</dt><dd>{row.name}</dd></div><div><dt>Confidence in this result</dt><dd>{row.sure}</dd></div><div><dt>On the site</dt><dd>{row.usedOnSite}</dd></div><div><dt>Next check</dt><dd>{row.next}</dd></div></dl>
        {toast && <div className="run-toast" role="status" data-kind={toast.kind}>{toast.text}</div>}
      </li>;
    })}</ul>
  </>;
}

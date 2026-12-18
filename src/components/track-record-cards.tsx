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
  const [justStarted, setJustStarted] = useState<Record<string, number>>({});
  const [toasts, setToasts] = useState<Record<string, Toast>>({});
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const say = useCallback((name: string, kind: Toast["kind"], text: string) => {
    clearTimeout(timers.current[name]);
    setToasts(t => ({ ...t, [name]: { kind, text } }));
    timers.current[name] = setTimeout(() => setToasts(t => Object.fromEntries(Object.entries(t).filter(([k]) => k !== name))), 5000);
  }, []);
  const prev = useRef<Status | null>(null);
  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/research/runs", { cache: "no-store" });
      if (r.ok) {
        const next: Status = await r.json();
        const before = prev.current;
        prev.current = next;
        setStatus(next);
        if (before) for (const [name, s] of Object.entries(runSpecs)) {
          const a = s.workflow ? before.runs[s.workflow] : undefined, b = s.workflow ? next.runs[s.workflow] : undefined;
          if (a?.state === "running" && b && b.state !== "running") say(name, b.state === "success" ? "ok" : "error", b.state === "success" ? "Finished. Last run was successful." : "Finished, but the run failed. Check the Actions tab.");
        }
      }
    } catch { /* keep the last known status */ }
    setNow(new Date());
  }, [say]);
  useEffect(() => {
    let live = true;
    fetch("/api/research/runs", { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).catch(() => null).then(j => { if (live) { if (j) { prev.current = j; setStatus(j); } setNow(new Date()); } });
    return () => { live = false; };
  }, []);
  const anyRunning = (!!status && Object.values(status.runs).some(i => i.state === "running")) || Object.keys(justStarted).length > 0;
  useEffect(() => {
    if (!anyRunning) return;
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [anyRunning, load]);
  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);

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
      setJustStarted(j => ({ ...j, [name]: Date.now() }));
      setTimeout(() => setJustStarted(j => Object.fromEntries(Object.entries(j).filter(([k]) => k !== name))), 45_000);
      setTimeout(load, 4000);
    } catch { say(name, "error", "Could not reach the site. Try again."); }
  }

  const runningNames = [...new Set(rows.filter(r => (runSpecs[r.name].workflow && status?.runs[runSpecs[r.name].workflow!]?.state === "running") || r.name in justStarted).map(r => r.name))];
  const latest = status && Object.entries(runSpecs).flatMap(([name, s]) => {
    const i = s.workflow ? status.runs[s.workflow] : undefined;
    return i && i.lastRunAt && (i.state === "success" || i.state === "failed") ? [{ name, at: i.lastRunAt, ok: i.state === "success" }] : [];
  }).sort((a, b) => b.at.localeCompare(a.at))[0];

  return <>
    {runningNames.length > 0 && <section className="d-block run-status run-status-live" data-kind="good" data-soft aria-label="Running now" role="status">
      <b>Running now</b><span>{runningNames.join(", ")}</span>
    </section>}
    {latest && <section className="d-block run-status" data-kind={latest.ok ? "good" : "health"} data-soft aria-label="Last run">
      <b>{latest.ok ? "Last run was successful" : "Last run failed"}</b><span>{latest.name} · {when(latest.at)}</span>
    </section>}
    <ul className="record-cards" aria-label="Test results">{rows.map(row => {
      const spec = runSpecs[row.name];
      const running = infoFor(row.name)?.state === "running" || row.name in justStarted;
      const block = now && !running ? blockFor(row.name) : null;
      const next = now && spec ? nextRun(spec, now) : null;
      const tag = running ? "Running now" : spec.every ? everyLabel(spec) + (next ? " · next " + next.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) : "") : "Not scheduled yet";
      const toast = toasts[row.name];
      return <li key={row.name} className="d-block run-card" data-kind={kindOf(row.verdict)} data-running={running || undefined} data-soft>
        <button type="button" className="run-btn" aria-label={"Run " + row.name + " now"} aria-disabled={!!block || running} title={running ? "Running now" : block ?? "Run now"} onClick={() => run(row.name)}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" fill="currentColor"/></svg>
        </button>
        <span>{labels[row.verdict]}</span><small className="run-tag" data-running={running || undefined}>{tag}</small><h2>{row.question}</h2><p>{row.result}</p>
        <dl><div><dt>Test</dt><dd>{row.name}</dd></div><div><dt>Confidence in this result</dt><dd>{row.sure}</dd></div><div><dt>On the site</dt><dd>{row.usedOnSite}</dd></div><div><dt>Next check</dt><dd>{row.next}</dd></div></dl>
        {toast && <div className="run-toast" role="status" data-kind={toast.kind}>{toast.text}</div>}
      </li>;
    })}</ul>
  </>;
}

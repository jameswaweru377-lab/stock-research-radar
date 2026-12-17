"use client";
import { useEffect, useState } from "react";
import type { OwnerSecResearchEvidence } from "../lib/sec/owner-research-types";
import type { InsiderFilingEvidence, InsiderReportingOwner } from "../lib/sec/insider-filing";

/** Plain words for the SEC Form 4 transaction codes a trader meets most often.
 * Only P and S are open-market trades; the rest are awards, exercises and transfers. */
const codeNames: Record<string, string> = {
  P: "Bought on the market", S: "Sold on the market", A: "Award or grant", M: "Option exercise", X: "Option exercise",
  F: "Shares withheld for tax", G: "Gift", C: "Conversion", D: "Returned to the company", J: "Other", W: "Inheritance",
};
export const insiderCodeName = (code: string) => codeNames[code] ?? "Code " + code;

export type InsiderRow = { id: string; date: string; who: string; role: string; code: string; label: string; shares: number | null;
  price: number | null; value: number | null; after: number | null; side: "A" | "D" | null; planned: boolean; filed: string; url: string };

const num = (v: string | null) => { if (v === null) return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
function role(o: InsiderReportingOwner) {
  const parts = [o.officerTitle, o.isDirector ? "Director" : null, o.isTenPercentOwner ? "10% owner" : null].filter((p): p is string => !!p);
  return parts.length ? parts.join(", ") : o.isOfficer ? "Officer" : "Insider";
}

/** One row per reported non-derivative transaction, newest first. Joint filings list every owner. */
export function insiderRows(filings: readonly InsiderFilingEvidence[]): InsiderRow[] {
  const rows: InsiderRow[] = [];
  for (const f of filings) {
    if (f.status === "unavailable") continue;
    const who = f.owners.map(o => o.name).join(" & ") || "Unnamed reporting owner";
    const roles = [...new Set(f.owners.map(role))].join("; ");
    for (const t of f.transactions) {
      const shares = num(t.shares), price = num(t.pricePerShare);
      rows.push({ id: t.id, date: t.date, who, role: roles, code: t.code, label: insiderCodeName(t.code), shares, price,
        value: shares !== null && price !== null && price > 0 ? shares * price : null, after: num(t.sharesOwnedAfter),
        side: t.acquiredDisposed, planned: f.rule10b5OneReported === true, filed: f.filed, url: f.sourceUrl });
    }
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date) || b.filed.localeCompare(a.filed));
}

/** Open-market buys and sales only, since awards and tax withholding say little about an insider's view. */
export function insiderSummary(rows: readonly InsiderRow[]) {
  const buys = rows.filter(r => r.code === "P"), sales = rows.filter(r => r.code === "S");
  const total = (list: InsiderRow[]) => list.reduce((sum, r) => sum + (r.value ?? 0), 0);
  return { buys: buys.length, sales: sales.length, bought: total(buys), sold: total(sales), planned: sales.filter(r => r.planned).length };
}

const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: Math.abs(n) >= 1e6 ? "compact" : "standard", maximumFractionDigits: Math.abs(n) >= 1e6 ? 2 : 0 }).format(n);
const count = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });
const safeSec = (url: string) => /^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/\d{1,10}\/\d{18}\/[\w.-]*$/.test(url) ? url : null;

export function InsiderTable({ rows, filings }: { rows: InsiderRow[]; filings: number }) {
  const s = insiderSummary(rows), first = rows.at(-1)?.date, last = rows[0]?.date;
  return <>
    <p>{s.buys || s.sales
      ? <>Open-market trades in the latest {filings} filings: <b>{s.buys} {s.buys === 1 ? "buy" : "buys"}</b>{s.bought ? " (" + usd(s.bought) + ")" : ""} and <b>{s.sales} {s.sales === 1 ? "sale" : "sales"}</b>{s.sold ? " (" + usd(s.sold) + ")" : ""}{s.planned ? `, ${s.planned} under a pre-arranged trading plan` : ""}.</>
      : <>No open-market buys or sales in the latest {filings} filings. The rows are awards, exercises or tax withholding.</>}</p>
    <div className="overflow-x-auto" role="region" tabIndex={0} aria-label="Insider transactions">
      <table className="data-table"><thead><tr><th scope="col">Date</th><th scope="col">Insider</th><th scope="col">Type</th><th scope="col">Shares</th><th scope="col">Price</th><th scope="col">Value</th><th scope="col">Held after</th></tr></thead>
        <tbody>{rows.slice(0, 15).map(r => { const href = safeSec(r.url); return <tr key={r.id} data-code={r.code}>
          <td>{href ? <a href={href} target="_blank" rel="noreferrer">{r.date}</a> : r.date}</td>
          <td>{r.who}<br/><small className="muted">{r.role}</small></td>
          <td>{r.label}{r.planned && r.code === "S" ? <><br/><small className="muted">Pre-arranged plan</small></> : null}</td>
          <td className="tabular-nums">{r.shares === null ? "—" : (r.side === "D" ? "−" : "+") + count(r.shares)}</td>
          <td className="tabular-nums">{r.price === null || r.price <= 0 ? "—" : "$" + r.price.toFixed(2)}</td>
          <td className="tabular-nums">{r.value === null ? "—" : usd(r.value)}</td>
          <td className="tabular-nums">{r.after === null ? "—" : count(r.after)}</td></tr>; })}</tbody></table>
    </div>
    <p className="muted">SEC Forms 3, 4 and 5{first && last ? `, ${first} to ${last}` : ""}. Option and other derivative rows are left out. A filing alone does not explain why an insider traded.</p>
  </>;
}

type State = { symbol: string; status: "loading" | "ok" | "empty" | "error"; rows: InsiderRow[]; filings: number };
/** Loads once the main SEC reading has finished, so the page does not fire SEC requests at the same moment. */
export function InsiderActivity({ symbol, ready }: { symbol: string; ready: boolean }) {
  const [state, setState] = useState<State | null>(null);
  useEffect(() => {
    if (!ready) return;
    const c = new AbortController();
    void fetch("/api/account/research/sec-evidence?" + new URLSearchParams({ symbol, group: "insiders" }), { cache: "no-store", credentials: "same-origin", signal: c.signal })
      .then(r => r.ok ? r.json() as Promise<OwnerSecResearchEvidence> : null)
      .then(d => {
        if (c.signal.aborted) return;
        if (!d || d.symbol !== symbol || d.group !== "insiders" || d.status === "unavailable") { setState({ symbol, status: "error", rows: [], filings: 0 }); return; }
        const filings = "filings" in d ? d.filings.filter(f => f.status !== "unavailable") : [];
        const rows = insiderRows(filings);
        setState({ symbol, status: rows.length ? "ok" : "empty", rows, filings: filings.length });
      }).catch(() => { if (!c.signal.aborted) setState({ symbol, status: "error", rows: [], filings: 0 }); });
    return () => c.abort();
  }, [symbol, ready]);
  const current = state?.symbol === symbol ? state : null;
  return <section id="insiders" className="radar-overview-section"><h2>Insider trades</h2>
    {!current ? <p className="muted">Checking SEC insider filings…</p>
      : current.status === "ok" ? <InsiderTable rows={current.rows} filings={current.filings}/>
      : current.status === "empty" ? <p className="muted">The latest SEC insider filings list holdings only, with no trades.</p>
      : <p className="muted">No SEC insider filings could be read for this company just now.</p>}
  </section>;
}

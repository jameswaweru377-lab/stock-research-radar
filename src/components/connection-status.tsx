"use client";
import { useState } from "react";
import Link from "next/link";
import type { SystemStatus } from "../lib/system-status";
export function ConnectionStatus({ initial }: { initial: SystemStatus }) {
  const [status, setStatus] = useState(initial);
  const [backend, setBackend] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function check() {
    if (busy) return; setBusy(true); setMessage(""); setBackend("");
    try {
      const response = await fetch("/api/health", {cache:"no-store",signal:AbortSignal.timeout(8000)});
      if (!response.ok) throw new Error();
      const value = await response.json() as SystemStatus;
      if(value.status!=="ok" || value.liveExecution!==false) throw new Error();
      setStatus(value);
      if(value.pythonApi==="configured-unverified") {
        const probe = await fetch("/api/research/backend-health", {cache:"no-store", signal:AbortSignal.timeout(6500)});
        const evidence = await probe.json();
        setBackend(probe.ok && evidence?.status==="available" && evidence?.liveExecution===false ? "Health probe passed; research-only. Backtests require separate authorization." : "Backend health probe unavailable.");
      }
      setMessage("Configuration checked. External sources are not deemed verified merely because credentials exist.");
    } catch {setMessage("Configuration check failed. Last displayed state is not current evidence.");} finally {setBusy(false);}
  }
  const items = [["Market quotes (all US exchanges, 15 minutes delayed)",status.marketFeed,"/market-data"],["Historical IEX bars",status.historicalFeed,"/history"],["SEC filings and accounting facts",status.secFilings,"/reports"],["Account synchronization",status.cloudSync,"/account"],["Python research API",status.pythonApi,"/strategy-lab"]] as const;
  return <section className="panel p-5 space-y-4" aria-labelledby="connection-heading">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="eyebrow">Server configuration</p><h2 id="connection-heading" className="text-xl font-semibold">Connection readiness</h2></div><button className="control" onClick={()=>void check()} disabled={busy}>{busy?"Checking…":"Check configuration"}</button></div>
    <p className="muted text-sm">Configuration presence is not proof of a working feed. No credentials, personal data or broker connection are displayed.</p>
    <div className="studio-scroll" role="region" tabIndex={0} aria-label="Provider configuration status"><table className="data-table studio-indicators"><thead><tr><th scope="col">Data source / service</th><th scope="col">Availability</th><th scope="col">Verification</th></tr></thead><tbody>{items.map(([label,value,href])=><tr key={label}><th scope="row"><Link className="studio-link" href={href}>{label}</Link></th><td><span className="badge" data-status={value==="configured-unverified"?"imported":"unavailable"}>{value==="configured-unverified"?"Configured":value==="disabled"?"Disabled":"Unavailable"}</span></td><td className="studio-meta">{value==="configured-unverified"?"Verify separately":"No verified connection"}</td></tr>)}</tbody></table></div>
    <p className="text-sm" role="status">{message} {backend}</p><p className="muted text-sm">Research only · Live orders disabled · Lists, rankings and company figures rebuild automatically after each trading day.</p>
  </section>;
}

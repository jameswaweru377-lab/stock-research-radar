import type { Metadata } from "next";
import Link from "next/link";
import { ConnectionStatus } from "@/components/connection-status";
import { systemStatus } from "@/lib/system-status";
import { providerCoverage } from "@/lib/data/provider-coverage";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Data coverage" };

const label={supported:"Adapter supported",partial:"Partial capability",remaining:"Not implemented"} as const;
const tone={supported:"positive",partial:"warning",remaining:undefined} as const;
export default function CoveragePage() {
  const coverage=providerCoverage();
  return (
    <div className="terminal-coverage space-y-5">
      <h1 className="font-semibold tracking-tight">Data coverage &amp; health</h1>
      <p className="muted">Stock Research Radar scans the supported US-listed universe and progressively screens issuers under a fixed free-tier workload. The research shortlist contains up to 40 profiles requiring verified evidence, not every listing. Check actual observations, timestamps and issuer-screen progress before interpreting coverage.</p>
      <ConnectionStatus initial={systemStatus()} />
      <div className="grid gap-3 md:grid-cols-3" aria-label="Provider adapter coverage">
        {coverage.map(provider=><section key={provider.name} className="panel p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{provider.name}</h2><span className="studio-chip" data-tone={provider.configured?"positive":"warning"}>{provider.configured?"Configured, unverified":"Configuration missing or disabled"}</span></div>
          <p className="text-3xl font-semibold tabular-nums">{provider.percent}% <span className="muted text-lg">({provider.supported}/{provider.groups.length})</span></p>
          <p className="muted text-sm">Supported capability groups · {provider.partial} partial · {provider.remaining} remaining</p>
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--line)]" aria-hidden="true">
            <span style={{width:(100*provider.supported/provider.groups.length)+"%",background:"#16a34a"}}/>
            <span style={{width:(100*provider.partial/provider.groups.length)+"%",background:"#ca8a04"}}/>
          </div>
          <p className="muted text-xs">{provider.note}</p>
          {provider.extendedLabel&&<p className="muted text-xs">{provider.extendedLabel}: {provider.extendedConfigured?"Configured, unverified":"Disabled or not configured"}</p>}
          {provider.additionalConfiguration?.map(config=><p key={config.label} className="muted text-xs">{config.label}: {config.configured?"Configured, unverified":"Disabled or not configured"}</p>)}
        </section>)}
      </div>
      <p className="studio-callout">Capability counts measure the adapter implementation, not a percentage of all provider data, live API success, license entitlement or company coverage. Missing and stale observations remain unavailable. No extra calls are made to test providers when this page opens.</p>
      {coverage.map(provider=><section key={provider.name} className="panel p-4 space-y-3">
        <h2 className="text-xl font-semibold">{provider.name} capabilities</h2>
        <div className="overflow-x-auto" role="region" aria-label={provider.name+" data capability inventory"} tabIndex={0}>
          <table className="data-table"><thead><tr><th scope="col">Data</th><th scope="col">Capability</th><th scope="col">Coverage detail</th></tr></thead>
            <tbody>{provider.groups.map(item=><tr key={item.id}><th scope="row">{item.label}</th><td><span className="studio-chip" data-tone={tone[item.status]}>{label[item.status]}</span></td><td className="muted">{item.detail}</td></tr>)}</tbody>
          </table>
        </div>
      </section>)}
      <section className="panel p-4 space-y-3" aria-label="Actual coverage">
        <h2 className="text-xl font-semibold">Check actual observations</h2>
        <p className="muted">Use these views to inspect issuer-screen counts, source dates, known market-data gaps and completed-session history. Private data sources are not redistributed or counted as verified just because a key is configured.</p>
        <div className="flex flex-wrap gap-3"><Link className="control" href="/market-discovery" prefetch={false}>Market-wide screening progress</Link><Link className="control" href="/market-analysis" prefetch={false}>Market screener</Link><Link className="control" href="/discover">SEC issuer discovery</Link><Link className="control" href="/methodology">Research methodology</Link><Link className="control" href="/market-data">Price adjustments</Link><Link className="control" href="/calendar" prefetch={false}>Earnings calendar</Link></div>
      </section>
    </div>
  );
}

import type { SectorContext } from "../lib/studio/sector";

const fmt=(n:number|null,suffix="%")=>n===null?"Unavailable":n.toFixed(1)+suffix;
export function SectorContextView({context:c}:{context:SectorContext}){
 return <section className="panel p-5 space-y-4" aria-labelledby="sector-context-heading">
 <div><p className="eyebrow">Sector & industry</p><h3 id="sector-context-heading" className="text-xl font-semibold">{c.sector} · {c.industry}</h3><p className="muted text-sm">{c.sectorPeerCount} other tracked sector profiles · {c.industryPeerCount} tracked industry peers. These are comparisons within the research sample.</p></div>
 <div className="grid gap-3 sm:grid-cols-3">
 <div className="rounded-xl border border-[var(--line)] p-3"><p className="muted text-xs">1-year price return</p><p className="font-semibold text-xl">{fmt(c.returnComparison.companyReturn)}</p><p className="muted text-xs">Sector peer median: {fmt(c.returnComparison.medianReturn)} · {c.returnComparison.sampleCount} comparable peers</p><p className="muted text-xs">{c.returnComparison.asOf??"No matching dates"} · {c.returnComparison.source??"Unavailable"}</p></div>
 <div className="rounded-xl border border-[var(--line)] p-3"><p className="muted text-xs">Annual revenue growth</p><p className="font-semibold text-xl">{fmt(c.growthComparison.companyRevenueGrowth)}</p><p className="muted text-xs">Industry median: {fmt(c.growthComparison.medianRevenueGrowth)} · {c.growthComparison.sampleCount} peers</p><p className="muted text-xs">{c.growthComparison.asOf??"No matching dates"} · {c.growthComparison.source??"Unavailable"}</p></div>
 <div className="rounded-xl border border-[var(--line)] p-3"><p className="muted text-xs">Fiscal-year P/E proxy</p><p className="font-semibold text-xl">{fmt(c.valuationComparison.companyPe,"×")}</p><p className="muted text-xs">Industry median: {fmt(c.valuationComparison.medianPe,"×")} · {c.valuationComparison.sampleCount} peers</p><p className="muted text-xs">FY {c.valuationComparison.asOf??"Unavailable"} · price {c.valuationComparison.priceAsOf??"Unavailable"}</p></div>
 </div>
 <h4 className="font-semibold">{c.riskCategory}</h4>
 <ul className="list-disc pl-5 space-y-1 text-sm">{c.diligencePrompts.map(s=><li key={s}>{s}</li>)}</ul>
 <p className="muted text-xs">{c.limitations.join(" ")}</p>
 </section>;
}

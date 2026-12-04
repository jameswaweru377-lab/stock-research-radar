import type { Metadata } from "next";
import { MomentumRadar } from "@/components/momentum-radar";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Momentum Radar" };

export default function MomentumRadarPage() {
  return <div className="radar-redesign-page space-y-3">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="eyebrow">Market intelligence · Early detection</p>
        <h1 className="font-semibold tracking-tight">Momentum Radar</h1>
        <p className="muted mt-1 text-sm">Find unusual price acceleration and trading activity before large daily moves develop.</p>
      </div>
      <span className="badge" data-status="amber"><span className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-500"/>Experimental paper signals</span>
    </header>
    <MomentumRadar/>
  </div>;
}

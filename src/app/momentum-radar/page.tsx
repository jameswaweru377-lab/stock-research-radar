import type { Metadata } from "next";
import { MomentumRadar } from "@/components/momentum-radar";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Momentum Radar" };

export default function MomentumRadarPage() {
  return <div className="radar-redesign-page space-y-3">
    <h1 className="sr-only">Momentum Radar</h1>
    <MomentumRadar/>
  </div>;
}

import type { Metadata } from "next";
import { SteadyMovers } from "@/components/steady-movers";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Momentum" };

export default function MomentumRadarPage() {
  return <div className="radar-redesign-page space-y-3">
    <h1 className="sr-only">Momentum</h1>
    <SteadyMovers/>
  </div>;
}

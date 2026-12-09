import type { Metadata } from "next";
import { MomentumLeaders } from "@/components/momentum-leaders";
import { readMomentumLeaders } from "@/lib/market/listing-snapshot.server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Momentum" };

export default async function MomentumRadarPage() {
  const file = await readMomentumLeaders();
  return <div className="radar-redesign-page space-y-3">
    <h1 className="text-xl font-bold">Momentum</h1>
    <MomentumLeaders file={file}/>
  </div>;
}

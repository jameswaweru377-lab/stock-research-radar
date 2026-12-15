import type { Metadata } from "next";
import { MomentumLeaders } from "@/components/momentum-leaders";
import { PagePurpose, purposes } from "@/components/page-purpose";
import { readMomentumLeaders } from "@/lib/market/listing-snapshot.server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Momentum" };

export default async function MomentumRadarPage() {
  const file = await readMomentumLeaders();
  return <div className="radar-redesign-page space-y-3">
    <PagePurpose purpose={purposes.momentum}/>
    <MomentumLeaders file={file}/>
  </div>;
}

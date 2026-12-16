import { PageCover } from "../../components/page-cover";
import type { Metadata } from "next";
import { DevelopmentsMonitor } from "@/components/news-monitor";
import { getResearchNews } from "@/lib/studio/daily-research.server";

export const metadata: Metadata = { title: "Latest developments" };
export const dynamic = "force-dynamic";

export default async function DevelopmentsPage() {
  const evidence = await getResearchNews();
  return (
    <div className="d-stack d-tight">
      <PageCover kind="health" shape="pill" title="News that could matter" lede="Recent events that may affect the companies we follow, each with its source."/>
      <DevelopmentsMonitor initialEvidence={evidence}/>
    </div>
  );
}

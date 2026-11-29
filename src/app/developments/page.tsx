import type { Metadata } from "next";
import Link from "next/link";
import { DevelopmentsMonitor } from "@/components/news-monitor";
import { getResearchNews } from "@/lib/studio/daily-research.server";

export const metadata: Metadata = { title: "Latest developments" };
export const dynamic = "force-dynamic";

export default async function DevelopmentsPage() {
  const evidence = await getResearchNews();
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-2">
          <p className="eyebrow">Research desk</p>
          <h1 className="text-3xl font-semibold tracking-tight">Latest developments</h1>
          <p className="muted">Recent events that may affect your tracked US companies and market research.</p>
        </div>
        <Link className="control" href="/">Back to overview</Link>
      </header>
      <DevelopmentsMonitor initialEvidence={evidence}/>
    </div>
  );
}

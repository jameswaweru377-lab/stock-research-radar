import type { Metadata } from "next";
import Link from "next/link";
import { ResearchBoard } from "@/components/research-board";

export const metadata: Metadata = {
  title: "Research board",
  description: "Organize the bundled company research profiles by your own research stage.",
};

export default function ResearchBoardPage() {
  return (
    <div className="space-y-5">
      <header className="radar-page-heading">
        <div className="space-y-2">
          <p className="eyebrow">Personal research</p>
          <h1>Research board</h1>
          <p className="muted max-w-2xl">Organize the 11 bundled company profiles, track what you want to investigate, and keep your own research notes.</p>
        </div>
        <Link href="/screener" className="control inline-flex items-center justify-center font-semibold">Browse screener</Link>
      </header>
      <ResearchBoard />
    </div>
  );
}

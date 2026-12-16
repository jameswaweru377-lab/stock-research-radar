import { PageCover } from "../../components/page-cover";
import type { Metadata } from "next";
import Link from "next/link";
import { ResearchBoard } from "@/components/research-board";

export const metadata: Metadata = {
  title: "Research board",
  description: "Organize the bundled company research profiles by your own research stage.",
};

export default function ResearchBoardPage() {
  return (
    <div className="d-stack d-tight">
      <PageCover kind="shop" shape="dots" title="Your research board" lede="Sort the companies we have studied, decide what to look into next, and keep your own notes."><Link className="d-btn" href="/screener">Find more companies</Link></PageCover>
      <ResearchBoard />
    </div>
  );
}

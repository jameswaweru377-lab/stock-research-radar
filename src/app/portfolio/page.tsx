import type { Metadata } from "next";
import { PaperPortfolio } from "@/components/paper-portfolio";

export const metadata: Metadata = { title: "Paper portfolio" };

export default function PortfolioPage() {
  return <PaperPortfolio />;
}

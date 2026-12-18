import type { Metadata } from "next";
import Link from "next/link";
import { ContributionCalculator } from "@/components/contribution-calculator";
import { PaperPortfolio } from "@/components/paper-portfolio";

export const metadata: Metadata = { title: "Paper portfolio" };

import { normalizeSymbol } from "@/lib/data/symbol";

export default async function PortfolioPage({searchParams}:{searchParams:Promise<{symbol?:string}>}) {
  const {symbol}=await searchParams;
  const selected=typeof symbol==="string"?normalizeSymbol(symbol)??"":"";
  return <div className="d-stack"><p className="d-note">Want to watch the Grok and Gemini rules trade by themselves? <Link className="d-btn" href="/forward-test" prefetch={false}>Open the live paper test</Link></p><PaperPortfolio key={selected} initialSymbol={selected}/><details className="studio-details"><summary>How many dollars will my shillings buy?</summary><ContributionCalculator/></details></div>;
}

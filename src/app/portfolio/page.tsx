import type { Metadata } from "next";
import { ContributionCalculator } from "@/components/contribution-calculator";
import { PaperPortfolio } from "@/components/paper-portfolio";

export const metadata: Metadata = { title: "Paper portfolio" };

import { normalizeSymbol } from "@/lib/data/symbol";

export default async function PortfolioPage({searchParams}:{searchParams:Promise<{symbol?:string}>}) {
  const {symbol}=await searchParams;
  const selected=typeof symbol==="string"?normalizeSymbol(symbol)??"":"";
  return <div className="space-y-5"><PaperPortfolio key={selected} initialSymbol={selected}/><details className="studio-details"><summary>Contribution calculator · KSh to USD</summary><ContributionCalculator/></details></div>;
}

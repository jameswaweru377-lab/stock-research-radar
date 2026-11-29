import type { Metadata } from "next";
import { ContributionCalculator } from "@/components/contribution-calculator";
import { PaperPortfolio } from "@/components/paper-portfolio";

export const metadata: Metadata = { title: "Paper portfolio" };

export default function PortfolioPage() {
  return <div className="space-y-5"><PaperPortfolio /><details className="studio-details"><summary>Contribution calculator · KSh to USD</summary><ContributionCalculator/></details></div>;
}

import type { Metadata } from "next";
import { ResearchReports } from "@/components/research-reports";
import { getStockProvider } from "@/lib/data/provider";

export const metadata: Metadata = { title: "Research reports" };

export default async function ReportsPage() {
  const profiles = await getStockProvider().listStocks();
  return <ResearchReports profiles={profiles} />;
}

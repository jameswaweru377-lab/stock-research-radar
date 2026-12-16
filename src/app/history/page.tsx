import { PageCover } from "../../components/page-cover";
import type { Metadata } from "next";
import Link from "next/link";
import { HistoricalResearch } from "@/components/historical-research";

export const metadata: Metadata = {
  title: "Historical research",
  description: "Import authorized daily historical bars in your browser and inspect documented historical price observations.",
};

export default function HistoryPage() {
  return (
    <div className="d-stack d-tight">
      <PageCover kind="make" shape="map" title="Look back at old prices" lede="Load daily prices from a source you can name. They are history, never live quotes."><Link className="d-btn" href="/data-coverage">Where data comes from</Link></PageCover>
      <HistoricalResearch />
    </div>
  );
}

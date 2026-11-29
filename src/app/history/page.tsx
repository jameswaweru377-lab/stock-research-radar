import type { Metadata } from "next";
import Link from "next/link";
import { HistoricalResearch } from "@/components/historical-research";

export const metadata: Metadata = {
  title: "Historical research",
  description: "Import authorized daily historical bars in your browser and inspect documented historical price observations.",
};

export default function HistoryPage() {
  return (
    <div className="space-y-5">
      <header className="radar-page-heading">
        <div className="space-y-2">
          <p className="eyebrow">Historical prices &amp; technicals</p>
          <h1>Historical data explorer</h1>
          <p className="muted max-w-2xl">Inspect daily observations from a source you can document, without treating historical prices as live quotes.</p>
        </div>
        <Link className="control inline-flex items-center justify-center font-semibold" href="/data-coverage">Data coverage</Link>
      </header>
      <HistoricalResearch />
    </div>
  );
}

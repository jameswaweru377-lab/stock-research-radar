import { PageCover } from "../../components/page-cover";
import type { Metadata } from "next";
import Link from "next/link";
import { DiscoverySearch } from "@/components/discovery";

export const metadata: Metadata = { title: "Discover US-listed securities" };

export default async function DiscoverPage({searchParams}:{searchParams:Promise<{q?:string|string[]}>}) {
  const {q}=await searchParams;
  const initialQuery=typeof q==="string"?q.slice(0,80):"";
  return <div className="d-stack d-tight">
    <PageCover kind="media" shape="wave" title="Find any US company" lede="Search every company and ticker that files with the US market regulator, the SEC."/>
    <div className="studio-grid" data-layout="main-aside">
    <div className="studio-stack"><DiscoverySearch key={initialQuery} initialQuery={initialQuery}/></div>
    <aside className="panel studio-card">
      <h2 className="font-semibold">What this catalog covers</h2>
      <p className="muted text-sm">The SEC periodically publishes ticker, company name, CIK and exchange associations. We accept only selected named US exchanges, exclude OTC and conflicting identities, and do not infer security type or current listing status. Entries may include common shares, ADRs, warrants, units, debt or other instruments. Confirm the exact security in official filings before making any investment decision.</p>
      <p className="muted text-sm">Search considers catalog associations, not market performance. Automated scores and event monitoring remain limited to the curated research universe. A search result is not an investment recommendation or a full-market scan.</p>
      <a className="underline text-sm" href="https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data" target="_blank" rel="noreferrer">Official SEC data documentation and coverage limitations</a>
    <Link className="studio-link" href="/market-discovery" prefetch={false}>View the daily price screen →</Link>
    </aside></div>
  </div>;
}

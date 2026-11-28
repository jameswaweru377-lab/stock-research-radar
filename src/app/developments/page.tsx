import type { Metadata } from "next";
import Link from "next/link";
import { getUniverseNews } from "@/lib/studio/universe";
import type { NewsItem } from "@/lib/studio/types";

export const metadata: Metadata = { title: "Latest developments" };
export const dynamic = "force-dynamic";

const categoryLabels: Record<NewsItem["category"], string> = {
  earnings: "Earnings & guidance",
  leadership: "Leadership",
  regulatory: "Regulation & clinical research",
  corporate: "Corporate events",
  market: "Market conditions",
  other: "Company news",
};

function NewsTime({ value }: { value: string }) {
  return (
    <time dateTime={value} title={value}>
      {new Intl.DateTimeFormat("en-KE", {
        timeZone: "Africa/Nairobi", dateStyle: "medium", timeStyle: "short",
      }).format(new Date(value))} EAT
    </time>
  );
}

export default async function DevelopmentsPage() {
  const evidence = await getUniverseNews();
  const flagged = evidence.items.filter(item => item.material).length;
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-2">
          <p className="eyebrow">Research desk</p>
          <h1 className="text-3xl font-semibold tracking-tight">Latest developments</h1>
          <p className="muted">Recent events that may affect your tracked US companies and market research.</p>
        </div>
        <Link className="control" href="/">Back to overview</Link>
      </header>
      <section className="panel space-y-2 p-4" aria-labelledby="coverage-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="coverage-heading" className="font-semibold">News coverage</h2>
          <span className="badge" data-status={evidence.status === "ok" ? "ok" : "error"}>
            {evidence.status === "ok" ? "Feed checked" : "Evidence unavailable or incomplete"}
          </span>
        </div>
        <p className="muted text-sm">
          Source: {evidence.source}. {evidence.retrievedAt ? <>Retrieved <NewsTime value={evidence.retrievedAt} />.</> : "No validated retrieval timestamp."}
        </p>
        {evidence.reason && <p className="text-sm">{evidence.reason}</p>}
        <p className="muted text-sm">
          Checks use the latest data permitted by the existing account and refresh on access. Cached results may be reused for up to five minutes. This is not continuous monitoring.
          Publisher tags may include companies mentioned in an article without direct impact.
          Review flags are based on headline keywords, not verified events or buy or sell decisions.
        </p>
        <div className="flex flex-wrap gap-2">
          <span className="badge">{evidence.items.length} validated {evidence.items.length === 1 ? "article" : "articles"}</span>
          <span className="badge" data-status="delayed">{flagged} {flagged === 1 ? "possible material event" : "possible material events"}</span>
        </div>
      </section>
      <section className="panel overflow-hidden" aria-labelledby="news-heading">
        <h2 id="news-heading" className="border-b border-[var(--line)] px-4 py-3 text-lg font-semibold">
          {evidence.status === "ok" ? "Recent reports" : "Partial results"}
        </h2>
        {evidence.items.length ? (
          <ol>
            {evidence.items.map(item => (
              <li key={item.id} className="space-y-2 border-b border-[var(--line)] p-4 last:border-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="muted text-xs"><NewsTime value={item.publishedAt} /> · {item.source}</span>
                  <span className="badge">{categoryLabels[item.category]}</span>
                  {item.material && <span className="badge" data-status="delayed">Review needed</span>}
                  {!!item.unconfirmedSymbols?.length && <span className="badge" data-status="delayed">Unconfirmed issuer: {item.unconfirmedSymbols.join(", ")}</span>}
                </div>
                <h3 className="break-words text-base font-semibold">{item.headline}</h3>
                {item.summary && <p className="muted break-words text-sm">{item.summary}</p>}
                <div className="flex flex-wrap items-center gap-2">
                  {item.symbols.map(symbol => (
                    <Link key={symbol} href={symbol === "SPY" ? "/market-analysis" : `/stocks/${symbol}`} prefetch={false} className="badge hover:underline" aria-label={`Open ${symbol} research`}>{symbol}</Link>
                  ))}
                  {item.url ? (
                    <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-[var(--accent)] underline">
                      Read publisher article <span aria-hidden="true">↗</span><span className="sr-only"> (opens in new tab)</span>
                    </a>
                  ) : <span className="muted text-xs">Publisher link unavailable</span>}
                </div>
              </li>
            ))}
          </ol>
        ) : <p className="muted p-4">{evidence.status === "ok" ? "No matching articles were returned. This does not establish that no material events occurred." : "No validated recent articles are available from the provider."}</p>}
      </section>
    </div>
  );
}

import type { Metadata } from "next";
import { MarketsTabs } from "@/components/markets-tabs";
import { MarketMovers } from "@/components/market-movers";
import { readStrongButDown } from "@/lib/market/listing-snapshot.server";
import { getEarningsCalendar } from "@/lib/calendar/provider";
import { officialCalendar } from "@/lib/calendar/earnings";
import { earningsSoon } from "@/lib/market/worth-knowing";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata: Metadata = { title: "Market Movers" };

/** Resolves to null when the read takes longer than `ms`, so a slow calendar never holds the page. */
const within = <T,>(read: Promise<T>, ms: number) => Promise.race([read.catch(() => null), new Promise<null>(done => setTimeout(() => done(null), ms))]);

export default async function MarketMoversPage() {
  // Both are saved files or a once-a-day cached calendar, so the page makes no new provider calls for them.
  const now = new Date();
  const [down, calendar] = await Promise.all([within(readStrongButDown(), 2500), within(getEarningsCalendar(), 1500)]);
  const official = officialCalendar(now).filter(event => event.kind.toLowerCase().includes("earnings"))
    .map(event => ({ symbol: event.symbol, date: event.scheduledAt.slice(0, 10), kind: "announced" as const }));
  const estimates = (calendar?.status === "ok" || calendar?.status === "partial" ? calendar.rows : [])
    .map(row => ({ symbol: row.symbol, date: row.reportDate, kind: "estimate" as const }));
  return <div className="radar-redesign-page radar-movers-reference">
    <MarketsTabs current="/market-movers"/>
    <MarketMovers strongDown={down?.rows.map(row => row.symbol) ?? []} earnings={earningsSoon([...official, ...estimates], now)}/>
  </div>;
}

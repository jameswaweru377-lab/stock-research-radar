import { getListingSipSessions } from "@/lib/market/listing-sip";
import { readQualityList } from "@/lib/market/listing-snapshot.server";
import { parseRankedQuery, rankedPage } from "@/lib/market/ranked-list";
import { StudioDashboard } from "@/components/studio-dashboard";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [{ SPY, QQQ }, ranked] = await Promise.all([getListingSipSessions(["SPY", "QQQ"]), readQualityList()]);
  // Same order as the Ranked page.
  const top = ranked ? rankedPage(ranked.rows, parseRankedQuery({})).rows.slice(0, 5).map(({ symbol, price, position }) => ({ symbol, price, position })) : [];
  return <StudioDashboard benchmarkClose={SPY} nasdaqClose={QQQ} topRanked={top} />;
}

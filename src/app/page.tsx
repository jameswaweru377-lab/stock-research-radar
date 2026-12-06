import { getListingSipSessions } from "@/lib/market/listing-sip";
import { StudioDashboard } from "@/components/studio-dashboard";

export const dynamic = "force-dynamic";

export default async function Home() {
  const { SPY } = await getListingSipSessions(["SPY"]);
  return <StudioDashboard benchmarkClose={SPY} />;
}

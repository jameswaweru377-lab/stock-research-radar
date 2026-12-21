import { readListingSymbols,readMomentumLeaders,readStrongButDown,readStrongSnapshot } from "@/lib/market/listing-snapshot.server";
import { risingTopRows } from "@/lib/market/rising-session-moves";
import { StudioDashboard } from "@/components/studio-dashboard";
import { unavailableCalendar } from "@/lib/calendar/earnings";
import { comingUpFromCalendar } from "@/lib/calendar/items";
export const dynamic = "force-dynamic";
export default async function Home() {
 const [leaders,indexes,down,strong]=await Promise.all([
  readMomentumLeaders(),readListingSymbols(["SPY","QQQ","DIA","IWM"]),readStrongButDown(),readStrongSnapshot()]);
 // Keep official dates in the first paint; the existing Coming up card reads provider dates after mount.
 const calendar=unavailableCalendar("Company dates are checked after the dashboard loads.");
 const session=(symbol:string)=>indexes?.rows.find(row=>row.symbol===symbol)?.session;
  // eslint-disable-next-line react-hooks/purity -- server render; the time is only the first paint's clock
 return <StudioDashboard benchmarkClose={session("SPY")} nasdaqClose={session("QQQ")} dowClose={session("DIA")} russellClose={session("IWM")} breadth={indexes?.breadth} risingMembers={risingTopRows(leaders?.rows??[])} risingRankedSession={leaders?.session} strongDown={down?down.rows.slice(0,5):[]} strongWindows={strong.windows} strongDay={strong.day} strongSessions={{daily:strong.session,high:down?.session??null}} comingUp={comingUpFromCalendar(calendar,new Date())} comingUpComplete={false} initialTime={Date.now()}/>;
}

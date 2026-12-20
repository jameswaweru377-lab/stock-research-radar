import { readListingSymbols,readQualityList,readStrongButDown,readStrongSnapshot } from "@/lib/market/listing-snapshot.server";
import { rankFactorLabel } from "@/lib/research-workflow";
import { parseRankedQuery, rankedPage } from "@/lib/market/ranked-list";
import { StudioDashboard } from "@/components/studio-dashboard";
import { getEarningsCalendar } from "@/lib/calendar/provider";
import { unavailableCalendar, type EarningsCalendar } from "@/lib/calendar/earnings";
import { comingUpFromCalendar } from "@/lib/calendar/items";
/** The Calendar page's company dates, given 2 seconds; without them Coming up still shows the economy dates and market holidays. */
const calendarSoon = () => Promise.race([getEarningsCalendar().catch(() => unavailableCalendar("The calendar could not be read.")),
 new Promise<EarningsCalendar>(resolve => setTimeout(() => resolve(unavailableCalendar("The calendar took too long to read.")), 2000))]);
export const dynamic = "force-dynamic";
export default async function Home() {
 // The index funds do not depend on the ranked list, so read them beside it rather than after it.
 const [[top,leaders,rankedDate,signalLabels],indexes,down,strong,calendar]=await Promise.all([
  readQualityList().then(async ranked=>{const top=ranked?rankedPage(ranked.rows,parseRankedQuery({})).rows.slice(0,5):[];return [top,top.length?await readListingSymbols(top.map(row=>row.symbol)):null,ranked?.asof,ranked?.signalLabels??{}] as const;}),
  readListingSymbols(["SPY","QQQ","DIA","IWM"]),readStrongButDown(),readStrongSnapshot(),calendarSoon()]);
 const snapshot=indexes??leaders,rows=[...(indexes?.rows??[]),...(leaders?.rows??[])];
 const session=(symbol:string)=>rows.find(row=>row.symbol===symbol)?.session;
  // eslint-disable-next-line react-hooks/purity -- server render; the time is only the first paint's clock
 return <StudioDashboard benchmarkClose={session("SPY")} nasdaqClose={session("QQQ")} dowClose={session("DIA")} russellClose={session("IWM")} breadth={snapshot?.breadth} topRanked={top.map(({symbol,price,position,name,score,signals})=>({symbol,price,position,name,score,snapshotDate:rankedDate,factor:rankFactorLabel(signals,signalLabels),monthReturn:rows.find(row=>row.symbol===symbol)?.monthReturn??null}))} strongDown={down?down.rows.slice(0,5):[]} strongWindows={strong.windows} strongDay={strong.day} strongSessions={{daily:strong.session,high:down?.session??null}} comingUp={comingUpFromCalendar(calendar,new Date())} comingUpComplete={calendar.status!=="unavailable"} initialTime={Date.now()}/>;
}

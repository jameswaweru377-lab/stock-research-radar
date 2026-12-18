import { topMoves } from "@/lib/market/today-movers";
import { readListingMovers,readListingSymbols,readQualityList,readStrongButDown } from "@/lib/market/listing-snapshot.server";
import { parseRankedQuery, rankedPage } from "@/lib/market/ranked-list";
import { readMarketMap } from "@/lib/market/market-map.server";
import { StudioDashboard } from "@/components/studio-dashboard";
export const dynamic = "force-dynamic";
export default async function Home() {
 // The index funds do not depend on the ranked list, so read them beside it rather than after it.
 const [[top,leaders],map,indexes,down,gainers,losers]=await Promise.all([
  readQualityList().then(async ranked=>{const top=ranked?rankedPage(ranked.rows,parseRankedQuery({})).rows.slice(0,5):[];return [top,top.length?await readListingSymbols(top.map(row=>row.symbol)):null] as const;}),
  readMarketMap(),readListingSymbols(["SPY","QQQ","DIA","IWM"]),readStrongButDown(),readListingMovers("gainers"),readListingMovers("losers")]);
 const snapshot=indexes??leaders,rows=[...(indexes?.rows??[]),...(leaders?.rows??[])];
 const session=(symbol:string)=>rows.find(row=>row.symbol===symbol)?.session;
  // eslint-disable-next-line react-hooks/purity -- server render; the time is only the first paint's clock
 return <StudioDashboard map={map} benchmarkClose={session("SPY")} nasdaqClose={session("QQQ")} dowClose={session("DIA")} russellClose={session("IWM")} breadth={snapshot?.breadth} topRanked={top.map(({symbol,price,position,name,score})=>({symbol,price,position,name,score,monthReturn:rows.find(row=>row.symbol===symbol)?.monthReturn??null}))} strongDown={down?down.rows.slice(0,5):[]} movers={{up:topMoves(gainers,true),down:topMoves(losers,false)}} initialTime={Date.now()}/>;
}

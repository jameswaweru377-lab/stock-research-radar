import { readListingSymbols,readQualityList } from "@/lib/market/listing-snapshot.server";
import { parseRankedQuery, rankedPage } from "@/lib/market/ranked-list";
import { readMarketMap } from "@/lib/market/market-map.server";
import { StudioDashboard } from "@/components/studio-dashboard";
export const dynamic = "force-dynamic";
export default async function Home() {
 const [ranked,map]=await Promise.all([readQualityList(),readMarketMap()]);
 const top=ranked?rankedPage(ranked.rows,parseRankedQuery({})).rows.slice(0,5):[];
 const snapshot=await readListingSymbols([...new Set(["SPY","QQQ","DIA","IWM",...top.map(row=>row.symbol)])]);
 const session=(symbol:string)=>snapshot?.rows.find(row=>row.symbol===symbol)?.session;
  // eslint-disable-next-line react-hooks/purity -- server render; the time is only the first paint's clock
 return <StudioDashboard map={map} benchmarkClose={session("SPY")} nasdaqClose={session("QQQ")} dowClose={session("DIA")} russellClose={session("IWM")} breadth={snapshot?.breadth} topRanked={top.map(({symbol,price,position,name,score})=>({symbol,price,position,name,score,monthReturn:snapshot?.rows.find(row=>row.symbol===symbol)?.monthReturn??null}))} initialTime={Date.now()}/>;
}

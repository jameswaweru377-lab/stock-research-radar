import { readListingSymbols,readQualityList } from "@/lib/market/listing-snapshot.server";
import { parseRankedQuery, rankedPage } from "@/lib/market/ranked-list";
import { StudioDashboard } from "@/components/studio-dashboard";
export const dynamic = "force-dynamic";
export default async function Home() {
 const ranked=await readQualityList();
 const top=ranked?rankedPage(ranked.rows,parseRankedQuery({})).rows.slice(0,5):[];
 const snapshot=await readListingSymbols([...new Set(["SPY","QQQ","DIA",...top.map(row=>row.symbol)])]);
 const session=(symbol:string)=>snapshot?.rows.find(row=>row.symbol===symbol)?.session;
  // eslint-disable-next-line react-hooks/purity -- server render; the time is only the first paint's clock
 return <StudioDashboard benchmarkClose={session("SPY")} nasdaqClose={session("QQQ")} dowClose={session("DIA")} breadth={snapshot?.breadth} topRanked={top.map(({symbol,price,position,name,score})=>({symbol,price,position,name,score,monthReturn:snapshot?.rows.find(row=>row.symbol===symbol)?.monthReturn??null}))} initialTime={Date.now()}/>;
}

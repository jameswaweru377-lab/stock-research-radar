
import { notFound } from "next/navigation";
import {readListingSymbols} from "@/lib/market/listing-snapshot.server";
import { ChartWorkspace } from "@/components/chart-workspace";
import { UnlistedNote } from "@/components/unlisted-note";
export default async function ChartPage({params}:{params:Promise<{symbol:string}>}){
 const symbol=(await params).symbol.toUpperCase();
 if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol))notFound();
 const found=await readListingSymbols([symbol]),listing=found?.rows[0];
 return <>{found&&!listing&&<UnlistedNote symbol={symbol}/>}<ChartWorkspace symbol={symbol} exchange={listing?.exchange} companyName={listing?.name} sector={listing?.sector} averageVolume={listing?.session?.averageDailyVolume} volumeDate={listing?.session?.date}/></>;
}

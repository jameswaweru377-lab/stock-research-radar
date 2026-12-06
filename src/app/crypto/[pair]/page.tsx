import { notFound } from "next/navigation";
import { CryptoMarketWorkspace } from "@/components/crypto-market-workspace";
import { cryptoPairFromSlug } from "@/lib/market/crypto-market";
export const dynamic="force-dynamic";
export default async function CryptoOverviewPage({params}:{params:Promise<{pair:string}>}){
 const symbol=cryptoPairFromSlug((await params).pair);if(!symbol)notFound();
 return <CryptoMarketWorkspace key={symbol} overviewSymbol={symbol}/>;
}

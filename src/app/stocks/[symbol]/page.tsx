import {readCurrentExtendedContext} from "@/lib/market/extended-listings.server";
import {MarketFactsStrip} from "@/components/market-facts-strip";
import { notFound } from "next/navigation";
import { readListingDetails } from "@/lib/market/listing-snapshot.server";
import { listingDisplayQuote } from "@/lib/market/display-quote";
import { SymbolOverview } from "@/components/symbol-overview";
export const dynamic="force-dynamic";
export default async function StockPage({params}:{params:Promise<{symbol:string}>}){
 const symbol=(await params).symbol.toUpperCase();
 if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol))notFound();
 const snapshot=await readListingDetails(symbol),listing=snapshot?.rows[0];
 const context=await readCurrentExtendedContext(new Date(),snapshot?.session)??snapshot?.marketContext;
 const quote=listingDisplayQuote(symbol,listing?.session);
 return <><MarketFactsStrip context={context} sector={listing?.sector}/><SymbolOverview symbol={symbol} initialQuote={quote?.date===snapshot?.session?quote:null} listing={listing} peerData={snapshot?{peers:snapshot.peers??[],session:snapshot.session}:undefined}/></>;
}

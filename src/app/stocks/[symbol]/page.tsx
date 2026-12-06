import {readCurrentExtendedContext} from "@/lib/market/extended-listings.server";
import {formatFact,factProvenance} from "@/lib/facts/format";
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
 return <><MarketFactsStrip context={context} sector={listing?.sector}/><section className="panel p-3"><strong>Shares outstanding</strong><p>{formatFact(listing?.facts?.sharesOutstanding)}</p><small className="muted">{listing?.facts?.sharesOutstanding?factProvenance(listing.facts.sharesOutstanding):"SEC EDGAR companyfacts · Time unavailable"}. Reported issuer count, not float.</small></section><SymbolOverview symbol={symbol} initialQuote={quote?.date===snapshot?.session?quote:null} listing={listing} peerData={snapshot?{peers:snapshot.peers??[],session:snapshot.session}:undefined}/></>;
}

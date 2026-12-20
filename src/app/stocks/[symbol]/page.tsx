import { notFound, redirect } from "next/navigation";
import { UnlistedNote } from "@/components/unlisted-note";
import { readListingDetails, readQualityRank } from "@/lib/market/listing-snapshot.server";
import { listingDisplayQuote } from "@/lib/market/display-quote";
import { SymbolOverview } from "@/components/symbol-overview";
export const dynamic="force-dynamic";
export default async function StockPage({params,searchParams}:{params:Promise<{symbol:string}>;searchParams?:Promise<{tab?:string|string[]}>}){
 const symbol=(await params).symbol.toUpperCase();
 const initialTab=(await searchParams)?.tab==="financials"?"financials":undefined;
 if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol))notFound();
 const [snapshot,quality]=await Promise.all([readListingDetails(symbol),readQualityRank(symbol)]),listing=snapshot?.rows[0];
 const unlisted=Boolean(snapshot)&&!listing;
 // BRK-B is the same share class as BRK.B, which is how the listings spell it.
 if(unlisted&&/^[A-Z]+-[A-Z]$/.test(symbol))redirect(`/stocks/${symbol.replace("-",".")}${initialTab?"?tab=financials#company-research":""}`);
 const quote=listingDisplayQuote(symbol,listing?.session);
 return <>{unlisted&&<UnlistedNote symbol={symbol}/>}<SymbolOverview symbol={symbol} initialTab={initialTab} initialQuote={quote?.date===snapshot?.session?quote:null} listing={listing} peerData={snapshot?{peers:snapshot.peers??[],session:snapshot.session,basis:snapshot.peerBasis,industry:snapshot.peerIndustry}:undefined} quality={quality}/></>;
}

"use client";
import Link from "next/link";
import {useDisplayQuoteReading} from "./use-display-quotes";

/** For a ticker that is not in the listings snapshot: say so once no price exists either. */
export function UnlistedNote({symbol}:{symbol:string}){
 const {quotes,status}=useDisplayQuoteReading([symbol]);
 if(status!=="ready"||quotes[symbol])return null;
 return <p className="d-note" role="status">We have no listing or price for {symbol}. Check the spelling, or <Link href="/screener">search the list of US stocks</Link>.</p>;
}

import {fact,type Fact} from "./index";
import {assessShareCounts} from "../sec/events";
import type {NewsEvidence} from "../studio/types";
import {marketSessionDate} from "../studio/market-session";
export type SharesOutstandingFact=Fact<"shares">;
export type NewsFact=Fact<"stories">&{links:{title:string;url:string}[]};
export function reportedShares(payload:unknown,cik:string,now:Date):SharesOutstandingFact{
 const data=payload&&typeof payload==="object"?payload as {cik?:unknown;facts?:{dei?:unknown}}:null;
 const reading=assessShareCounts(data?{cik:data.cik,facts:{dei:data.facts?.dei}}:null,cik,now.toISOString(),now);
 const latest=reading.latest;
 return fact(latest?.taxonomy==="dei"?latest.shares:null,"shares","SEC EDGAR companyfacts · dei:EntityCommonStockSharesOutstanding",latest?.asOf??now.toISOString());
}
export function sessionNews(evidence:NewsEvidence,symbol:string,session:string,now:Date):NewsFact{
 const items=evidence.items.filter(i=>marketSessionDate(new Date(i.publishedAt))===session&&i.symbols.includes(symbol)&&!i.unconfirmedSymbols?.includes(symbol));
 const incomplete=evidence.status!=="ok"||/additional articles may exist|could not be corroborated/.test(evidence.reason??"");
 return {...fact(incomplete&&!items.length?null:items.length,"stories",evidence.source+" · limited matching coverage",evidence.retrievedAt??now.toISOString()),links:items.filter(i=>i.url).slice(0,10).map(i=>({title:i.headline,url:i.url!}))};
}

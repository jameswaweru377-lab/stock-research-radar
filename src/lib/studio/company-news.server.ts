import {unstable_cache} from "next/cache";
import {getNewsEvidence} from "./news";
import {ownerFinnhubEvidence} from "./finnhub-evidence-server";
import {combineCompanyNews} from "./company-news";
import {recordNewsUsage} from "./news-usage";

/** Shared bounded Alpaca read for the News tab and Why moving. No new durable provider store. */
export const cachedSymbolNews=unstable_cache((symbol:string)=>getNewsEvidence([symbol]),["radar-symbol-news-v2"],{revalidate:300});

export async function loadCompanyNews(symbol:string,name:string|undefined,now=new Date(),window?:{start:number;end:number},allowFallback=true){
 const alpaca=await cachedSymbolNews(symbol).catch(()=>null);
 let screened=0,eligible=0;
 const measure=(n:number,k:number)=>{screened=n;eligible=k;};
 const primary=combineCompanyNews(symbol,alpaca,null,now,name,measure);
 const recent=primary.items.filter(item=>{
  const at=Date.parse(item.publishedAt);
  return !item.unconfirmed&&at>=(window?window.start-24*3600_000:now.valueOf()-24*3600_000)&&at<=(window?window.end:now.valueOf());
 });
 // Only skip a secondary request if there is useful, timely coverage, including a major event.
 const sufficient=recent.length>=2&&recent.some(item=>item.priority==="high");
 if(sufficient||!allowFallback){
  recordNewsUsage("stock",{evaluations:1,screened,eligible,displayed:primary.items.length,fallbackSkipped:sufficient&&allowFallback?1:0});
  return {...primary,finnhub:{status:"not-needed" as const,retrievedAt:null}};
 }
 const finnhub=await ownerFinnhubEvidence(symbol,"news","company-news").then(rows=>rows[0]??null).catch(()=>null);
 const result=combineCompanyNews(symbol,alpaca,finnhub,now,name,measure);
 recordNewsUsage('stock',{evaluations:1,screened,eligible,displayed:result.items.length,fallbackChecked:1});
 return result;
}

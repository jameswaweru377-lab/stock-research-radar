/** The publication-aware Ranked record: buy at the first regular open after a verified publication.
 * Same holding rule as the legacy practice basket (ranked-track.ts); only the entry, prices and benchmark
 * conventions differ. SPY is shown without costs: no approved method gives it any here. */
import {firstSessionOpeningAfter} from "../studio/market-session";
import {chooseIndustryHoldings,periodReturns,rebalanceCost,type IndustrySelection} from "./ranked-track";

export type Publication={sha256:string;asof:string;publishedAt:string;generatedAt:string|null};
type Result={gross:number|null;net:number|null;spy:number|null};
export type Basket={publication:Publication;entry:string;holdings:string[];bought:string[];sold:string[];cost:number;result?:Result&{to:string}};
export type Mark=Result&{asOf:string|null;status:"ok"|"pending"|"unavailable";reason?:string};
export type PublishedRecord={version:1;baskets:Basket[];mark:Mark|null;updatedAt?:string};
/** open: the entry day's opens. close: the end marks (opens of the next entry day when closing a period). */
export type Prices={open:Record<string,number|null|undefined>;close:Record<string,number|null|undefined>};

/** Appends a basket for a new ranking date. A same-date re-publication never rewrites one. */
export function addBasket(record:PublishedRecord|null,publication:Publication,order:readonly string[],selection:IndustrySelection,
 dollars:Record<string,number|null|undefined>):PublishedRecord|null{
 const last=record?.baskets.at(-1);
 if(last&&publication.asof<=last.publication.asof)return record;
 const entry=firstSessionOpeningAfter(new Date(publication.publishedAt));
 if(!entry||(last&&entry<=last.entry))return record;
 const previous=last?.holdings??[],holdings=chooseIndustryHoldings(order,previous,selection);
 const {sold,bought,cost}=rebalanceCost(previous,holdings,dollars);
 return {version:1,mark:null,baskets:[...record?.baskets??[],{publication,entry,holdings,bought,sold,cost}]};
}

function returns(basket:Basket,prices:Prices):Result&{missing:string[]}{
 const valid=(v:number|null|undefined):v is number=>typeof v==="number"&&v>0&&Number.isFinite(v);
 const missing=[...basket.holdings,"SPY"].filter(s=>!valid(prices.open[s])||!valid(prices.close[s]));
 if(missing.length)return {gross:null,net:null,spy:null,missing};
 const gross=periodReturns(basket.holdings.map(symbol=>({symbol,base:prices.open[symbol]!})),prices.close,true).gross!;
 return {gross,net:(1+gross)*(1-basket.cost)-1,spy:prices.close.SPY!/prices.open.SPY!-1,missing};
}

/** session: the last completed regular session. pricesFor returns one split-adjusted series for the request. */
export async function evaluate(record:PublishedRecord,session:string,pricesFor:(basket:Basket,to:string,toOpen:boolean)=>Prices|Promise<Prices>):Promise<PublishedRecord>{
 const baskets=await Promise.all(record.baskets.map(async(basket,i)=>{
  const next=record.baskets[i+1];
  if(basket.result||!next||next.entry>session)return basket;
  const {missing,...result}=returns(basket,await pricesFor(basket,next.entry,true));
  // A missing price leaves the period open so that a later refresh can complete it.
  return missing.length?basket:{...basket,result:{...result,to:next.entry}};
 }));
 const current=[...baskets].reverse().find(b=>b.entry<=session);
 if(!current)return {...record,baskets,mark:{asOf:null,gross:null,net:null,spy:null,status:"pending",reason:"Waiting for the open of "+baskets[0].entry}};
 const next=baskets[baskets.indexOf(current)+1];
 const {missing,...result}=returns(current,await pricesFor(current,next?.entry??session,!!next));
 return {...record,baskets,mark:{...result,asOf:next?.entry??session,...(missing.length?{status:"unavailable" as const,reason:"No verified price for "+missing.join(", ")}:{status:"ok" as const})}};
}

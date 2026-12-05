import {marketSessionState,marketSessionTradingDate,type MarketSessionState} from "../studio/market-session";
import type {AlpacaDataFeed} from "./alpaca";

export const SESSION_QUOTE_MAX_AGE=15*60_000;
export type SessionQuote={
 price:number;previousClose:number|null;changePercent:number|null;asOf:string;previousCloseAsOf:string|null;
 session?:MarketSessionState;feed?:AlpacaDataFeed|null;priceKind?:"last-trade"|"indicative-midpoint";status?:"current"|"stale";
};
const positive=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>0;
const stamp=(v:unknown):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v));
const record=(v:unknown):Record<string,unknown>|null=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:null;

/** Returns the newest valid observation, including a clearly marked last-known price when regular trading is closed. */
export function currentSessionQuote(value:unknown,symbol:string,now:Date,maxAge=SESSION_QUOTE_MAX_AGE):SessionQuote|null{
 if(!record(value)||!Number.isFinite(now.valueOf()))return null;
 const q=value as Record<string,unknown>;
 if(q.symbol!==symbol||!positive(q.price)||!stamp(q.asOf))return null;
 const asOf=new Date(q.asOf),age=now.valueOf()-asOf.valueOf();
 if(age<0||age>7*24*60*60_000)return null;
 const evidence=record(q.marketEvidence),rawFeed=evidence?.feed??q.feed;
 const feed=(rawFeed==="IEX"?"iex":rawFeed==="iex"||rawFeed==="delayed_sip"||rawFeed==="overnight"?rawFeed:null) as AlpacaDataFeed|null;
 const priceKind=q.priceKind==="indicative-midpoint"?"indicative-midpoint":"last-trade";
 const stateAt=marketSessionState(asOf),stateNow=marketSessionState(now);
 const allowedAge=feed==="overnight"?5*60_000:feed==="delayed_sip"?20*60_000:maxAge;
 const current=stateNow!=="closed"&&stateAt===stateNow&&
  marketSessionTradingDate(asOf)===marketSessionTradingDate(now)&&age<=allowedAge;
 const previousClose=positive(q.previousClose)?q.previousClose:null;
 const changePercent=previousClose!==null?(q.price/previousClose-1)*100:null;
 const previousCloseAsOf=stamp(q.previousCloseAsOf)?q.previousCloseAsOf:null;
 return {price:q.price,previousClose,changePercent:changePercent!==null&&Number.isFinite(changePercent)?changePercent:null,
  asOf:q.asOf,previousCloseAsOf,session:stateAt,feed,priceKind,status:current?"current":"stale"};
}

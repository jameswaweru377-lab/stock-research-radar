import {marketSessionOpen, marketSessionDate, previousMarketSessionDate} from "../studio/market-session";

export const SESSION_QUOTE_MAX_AGE=15*60_000;
export type SessionQuote={price:number;previousClose:number;changePercent:number;asOf:string;previousCloseAsOf:string};
const positive=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>0;
const stamp=(v:unknown):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v));

/** An actual regular-session IEX trade vs the prior IEX daily close. Never use a historical return as today's move. */
export function currentSessionQuote(value:unknown,symbol:string,now:Date,maxAge=SESSION_QUOTE_MAX_AGE):SessionQuote|null{
 if(!value||typeof value!=="object"||!marketSessionOpen(now))return null;
 const q=value as Record<string,unknown>;
 if(q.symbol!==symbol||!positive(q.price)||!positive(q.previousClose)||!stamp(q.asOf)||!stamp(q.previousCloseAsOf))return null;
 const trade=new Date(q.asOf),prior=new Date(q.previousCloseAsOf);
 const age=now.valueOf()-trade.valueOf();
 if(age<0||age>maxAge||!marketSessionOpen(trade)||marketSessionDate(trade)!==marketSessionDate(now)||marketSessionDate(prior)!==previousMarketSessionDate(now))return null;
 const changePercent=(q.price/q.previousClose-1)*100;
 return Number.isFinite(changePercent)?{price:q.price,previousClose:q.previousClose,changePercent,asOf:q.asOf,previousCloseAsOf:q.previousCloseAsOf}:null;
}

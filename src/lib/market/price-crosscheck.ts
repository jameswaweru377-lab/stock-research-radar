/** Second-source price check. The site's last completed close for a few large stocks (Alpaca SIP, split-adjusted,
 * from the saved listings snapshot) is compared with Finnhub's previous close. Two independent feeds agree to within
 * cents on these stocks, so a gap above 1% means one of them is wrong: a split one feed has not applied, a stale
 * session or a bad bar. Results are booleans for the health probe; prices never leave the server. */
import {marketSessionDate} from "../studio/market-session";

export const crossCheckSymbols=["AAPL","MSFT","NVDA","AMZN","GOOGL","META","AVGO","TSLA","JPM","LLY"] as const;
export const crossCheckTolerance=0.01;
export const crossCheckSource="Finnhub quote previous close";

export type PriceCheck={
 symbol:string;status:"match"|"mismatch"|"unchecked";
 siteClose:number|null;otherClose:number|null;differencePercent:number|null;reason:string;
};
export type PriceCheckFile={version:1;session:string;checkedAt:string;source:typeof crossCheckSource;checks:PriceCheck[]};
export type OtherQuote={previousClose:number|null;asOf:string|null};

const positive=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>0;
const splitRatios=[2,3,4,5,8,10,15,20,25,30,40,50,100];
const unchecked=(symbol:string,siteClose:number|null,reason:string):PriceCheck=>({symbol,status:"unchecked",siteClose,otherClose:null,differencePercent:null,reason});

/** The other feed's previous close only describes `session` when its quote comes from a later session. */
export function comparePreviousClose(symbol:string,session:string,siteClose:number|null,quote:OtherQuote|null):PriceCheck{
 if(!positive(siteClose))return unchecked(symbol,null,"The site has no close for "+session+".");
 if(!quote||!positive(quote.previousClose)||!quote.asOf)return unchecked(symbol,siteClose,"Finnhub returned no usable previous close.");
 const quoteDay=marketSessionDate(new Date(quote.asOf));
 if(!quoteDay||quoteDay<=session)return unchecked(symbol,siteClose,"Finnhub's quote is not from a session after "+session+".");
 const ratio=quote.previousClose/siteClose,differencePercent=(ratio-1)*100;
 const base={symbol,siteClose,otherClose:quote.previousClose,differencePercent};
 if(Math.abs(ratio-1)<=crossCheckTolerance)return {...base,status:"match",reason:"The two feeds agree."};
 const larger=Math.max(ratio,1/ratio),split=splitRatios.find(r=>Math.abs(larger/r-1)<=0.02);
 return {...base,status:"mismatch",reason:split?"The closes differ about "+split+" times, which looks like a split one feed has not applied.":"The closes differ by "+differencePercent.toFixed(2)+"%."};
}

export function validPriceCheckFile(value:unknown):value is PriceCheckFile{
 const f=value as PriceCheckFile|null;
 return !!f&&f.version===1&&typeof f.session==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(f.session)&&Number.isFinite(Date.parse(f.checkedAt))&&
  f.source===crossCheckSource&&Array.isArray(f.checks)&&f.checks.every(c=>typeof c?.symbol==="string"&&["match","mismatch","unchecked"].includes(c.status));
}

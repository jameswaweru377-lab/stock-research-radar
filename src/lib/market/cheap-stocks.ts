/** Cheap but liquid stocks, and how close each is to its lowest price of the past year. Information only: cheap stocks can be manipulated
 * and can fall to zero, and a stock near its low can keep falling. This is a research list, never a buy signal. */
import type {DailyBar} from "./momentum-leaders";
export const cheapRules={maxPrice:5,minDollarVolume:500_000,minBars:60,nearLow:0.10};
export type CheapRow={symbol:string;name:string;price:number;change1d:number|null;yearLow:number;yearHigh:number;fromLow:number;fromHigh:number;dollarVolume:number;nearLow:boolean};
export type CheapFile={version:1;session:string;generatedAt:string;evaluated:number;rows:CheapRow[]};
const mean=(xs:readonly number[])=>xs.reduce((s,x)=>s+x,0)/xs.length;

/** Null unless the last close is at most $5, there are 60+ clean days, and the 20-day average trades $500k or more a day. */
export function cheapMetrics(bars:readonly DailyBar[]){
 const ok=bars.filter(b=>b.c>0&&b.h>0&&b.l>0&&Number.isFinite(b.v)&&b.v>=0);
 if(ok.length<cheapRules.minBars)return null;
 const last=ok[ok.length-1].c;
 if(last>cheapRules.maxPrice)return null;
 const recent=ok.slice(-20);
 const dollarVolume=mean(recent.map(b=>b.c*b.v));
 if(recent.length<20||dollarVolume<cheapRules.minDollarVolume)return null;
 const year=ok.slice(-252),yearLow=Math.min(...year.map(b=>b.l)),yearHigh=Math.max(...year.map(b=>b.h));
 return {last,yearLow,yearHigh,fromLow:last/yearLow-1,fromHigh:last/yearHigh-1,dollarVolume,nearLow:last/yearLow-1<=cheapRules.nearLow};
}
/** Catalog rows worth fetching history for: ordinary shares at $5 or less that traded at least $100,000 on the last day.
 * The 20-day $500,000 check is done on the bars. These stocks sit below the momentum scan's $5 and $10M floors, so they get their own pass. */
export function cheapUniverse<T extends {symbol:string;name:string;etf?:boolean;session?:{close:number;volume:number}}>(rows:readonly T[]):T[]{
 return rows.filter(r=>!r.etf&&r.session&&r.session.close>0&&r.session.close<=cheapRules.maxPrice&&r.session.close*r.session.volume>=cheapRules.minDollarVolume/5
  &&/^[A-Z]{1,5}(\.[A-Z])?$/.test(r.symbol)&&!/\b(warrants?|rights?|units?|notes?|preferred|debentures?|acquisition corp)\b/i.test(r.name));
}
/** Closest to its 1-year low first. */
export const orderCheap=(rows:CheapRow[])=>[...rows].sort((a,b)=>a.fromLow-b.fromLow||b.dollarVolume-a.dollarVolume||a.symbol.localeCompare(b.symbol)).slice(0,200);
export const cheapNote="Stocks priced at $5 or less that trade at least $500,000 a day. A low share price does not mean low valuation. These stocks can swing wildly, be pushed around, or fall to zero. A stock near its 1-year low can keep falling. Something to research, not a signal to buy.";

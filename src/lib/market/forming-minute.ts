import type {ChartBar} from "./chart-intervals";
export type FormingQuote={bid:number;ask:number;asOf:string};
export type FormingTrade={price:number;asOf:string};
export type FormingMinute={bar:ChartBar;asOf:number;kind:"trade"|"midpoint"};
/** Provisional observations only. Do not write these to provider history. */
export function formingMinute(previous:FormingMinute|null,base:ChartBar|undefined,quote:FormingQuote|null,trade:FormingTrade|null,now:number):FormingMinute|null{
 const bucket=Math.floor(now/60000)*60000;
 const valid=(p:number,t:number)=>Number.isFinite(p)&&p>0&&Number.isFinite(t)&&t>=bucket&&t<=now+1000&&now-t<=15000;
 const qt=quote?Date.parse(quote.asOf):0,tt=trade?Date.parse(trade.asOf):0;
 const midpoint=quote&&quote.ask>=quote.bid&&quote.bid>0?(quote.bid+quote.ask)/2:0;
 const qValid=valid(midpoint,qt),tValid=!!trade&&valid(trade.price,tt);
 const prior=previous&&Date.parse(previous.bar.timestamp)===bucket?previous:null;
 if(!qValid&&!tValid)return null;
 const kind=tValid&&(!qValid||tt>=qt)?"trade":"midpoint";
 const asOf=kind==="trade"?tt:qt;
 if(prior&&asOf<=prior.asOf)return prior;
 const raw=kind==="trade"?trade!.price:midpoint;
 const price=kind==="midpoint"&&prior?prior.bar.close*.35+raw*.65:raw;
 const seed=base&&Date.parse(base.timestamp)===bucket?base:null;
 const open=seed?.open??prior?.bar.open??price;
 return {asOf,kind,bar:{timestamp:new Date(bucket).toISOString(),open,high:Math.max(seed?.high??open,prior?.bar.high??open,price),low:Math.min(seed?.low??open,prior?.bar.low??open,price),close:price,volume:seed?.volume??0}};
}

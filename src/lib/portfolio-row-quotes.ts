import {activeDelayedSession,exactHoldingTicker,isCurrentPortfolioMark,portfolioQuoteRefreshMs,type DelayedPortfolioMark,type PortfolioCompletedChange} from "./portfolio-delayed";
import {holdingMarketQuote} from "./portfolio-holdings-market";
import type {Holding} from "./personal-holdings";

type Marks=Readonly<Record<string,DelayedPortfolioMark>>;
type RowMark=Pick<DelayedPortfolioMark,"price"|"asOf">;
export type PortfolioRowQuotes={key:string;session:string;marks:Readonly<Record<string,RowMark>>};

function positionKey(row:Holding){
  const shares=Number(row.shares);
  return exactHoldingTicker(row.label)&&Number.isFinite(shares)&&shares>0 ? JSON.stringify([row.account,row.label,shares]) : null;
}
export function holdingQuoteRowsKey(rows:readonly Holding[]){
  return rows.flatMap(row=>{const identity=positionKey(row);return identity?[identity]:[]}).sort().join("\n");
}

export function decodePortfolioMarks(raw:unknown,symbols:string):Record<string,DelayedPortfolioMark>|null{
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
  const input=raw as Record<string,unknown>;
  const marks:Record<string,DelayedPortfolioMark>={};
  for(const symbol of symbols.split(",")){
    const value=Object.hasOwn(input,symbol)?input[symbol]:undefined;
    if(!value||typeof value!=="object")continue;
    const {price,asOf,dayChangeBps,previousClose}=value as Record<string,unknown>;
    if(typeof price!=="number"||!Number.isFinite(price)||price<=0||typeof asOf!=="string"||!Number.isFinite(Date.parse(asOf)))continue;
    marks[symbol]={price,asOf,
      ...(typeof dayChangeBps==="number"&&Number.isSafeInteger(dayChangeBps)?{dayChangeBps}:{}),
      ...(typeof previousClose==="number"&&Number.isFinite(previousClose)&&previousClose>0?{previousClose}:{}),
    };
  }
  return marks;
}

export function retainPortfolioRowQuotes(
  prior:PortfolioRowQuotes|undefined,key:string,symbols:string,marks:Marks,now:number,
):PortfolioRowQuotes|undefined{
  const session=activeDelayedSession(now);
  if(!key||!session)return;
  const tracked=new Set(key.split("\n").map(part=>(JSON.parse(part) as [string,string,number])[1]));
  const next:Record<string,RowMark>=prior?.key===key&&prior.session===session ? {...prior.marks} : {};
  for(const symbol of symbols.split(",")){
    const mark=tracked.has(symbol)&&Object.hasOwn(marks,symbol)?marks[symbol]:undefined;
    if(!mark||!isCurrentPortfolioMark(mark,now))continue;
    if(!next[symbol]||Date.parse(mark.asOf)>=Date.parse(next[symbol].asOf))next[symbol]={price:mark.price,asOf:mark.asOf};
  }
  return Object.keys(next).length ? {key,session,marks:next} : undefined;
}

export function holdingRowMarketQuote(row:Holding,marks:Marks,now:number,cache:PortfolioRowQuotes|undefined,completed?:PortfolioCompletedChange){
  const current=holdingMarketQuote(row,marks,now,completed);
  const identity=positionKey(row);
  const last=identity&&cache&&cache.session===activeDelayedSession(now)&&cache.key.split("\n").includes(identity)
    &&Object.hasOwn(cache.marks,row.label)?cache.marks[row.label]:undefined;
  if(last&&Date.parse(last.asOf)<=now-15*portfolioQuoteRefreshMs&&(!current||Date.parse(last.asOf)>Date.parse(current.mark.asOf))){
    const valueCents=Number(row.shares)*last.price*100;
    if(Number.isSafeInteger(Math.round(valueCents)))return {mark:last,valueCents,retained:true};
  }
  return current ? {...current,retained:false} : null;
}

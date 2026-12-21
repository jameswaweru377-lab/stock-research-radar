import {holdingMarketQuote} from "./portfolio-holdings-market";
import {canRefreshPortfolioQuotes,type DelayedPortfolioMark} from "./portfolio-delayed";
import type {Holding} from "./personal-holdings";
import {marketSessionDate} from "./studio/market-session";

export type PortfolioValueObservation={
  session:string; holdings:string; evidence:string; at:number;
  values:Readonly<Record<string,number>>;
};
const maxPoints=24;
const maxWindowMs=30*60_000;

export function portfolioValueObservation(rows:readonly Holding[],marks:Readonly<Record<string,DelayedPortfolioMark>>,now:number):PortfolioValueObservation|null {
  if (!canRefreshPortfolioQuotes(now)) return null;
  let session="",total=0;
  const holdings:string[]=[];
  const evidence:string[]=[];
  const values:Record<string,number>={};
  for (const row of rows) {
    const position=JSON.stringify([row.account,row.label,Number(row.shares)]);
    holdings.push(position);
    const returned=Object.hasOwn(marks,row.label)?marks[row.label]:undefined;
    // Keep a stable batch identity even when an unchanged mark ages off the eligible list.
    if(returned)evidence.push(JSON.stringify([row.label,returned.asOf,returned.price]));
    const quote=holdingMarketQuote(row,marks,now);
    if (!quote) continue;
    const day=marketSessionDate(new Date(quote.mark.asOf));
    if (!day || (session&&day!==session)) return null;
    session=day;
    total+=quote.valueCents;
    values[position]=quote.valueCents;
  }
  return session&&Number.isSafeInteger(Math.round(total)) ? {
    session,holdings:JSON.stringify(holdings.sort()),evidence:JSON.stringify(evidence.sort()),at:now,values,
  } : null;
}

function commonPositions(series:readonly PortfolioValueObservation[]){
  return series.length ? Object.keys(series[0].values).filter(position=>
    series.every(point=>Object.hasOwn(point.values,position))) : [];
}

export function projectPortfolioValueSeries(series:readonly PortfolioValueObservation[]){
  const common=commonPositions(series);
  return {compared:common.length,points:common.length ? series.map(point=>({
    at:point.at,cents:Math.round(common.reduce((sum,position)=>sum+point.values[position],0)),
  })) : []};
}

export function advancePortfolioValueSeries(
  prior:readonly PortfolioValueObservation[],point:PortfolioValueObservation|null,
):readonly PortfolioValueObservation[] {
  if (!point) return prior.length ? [] : prior;
  const last=prior.at(-1);
  if (!last || point.session!==last.session || point.holdings!==last.holdings || point.at<last.at) return [point];
  if (point.evidence===last.evidence) return prior;
  const recent=[...prior.slice(0,point.at===last.at ? -1 : prior.length)
    .filter(old=>old.at>=point.at-maxWindowMs).slice(1-maxPoints),point];
  const best=Math.max(...recent.map(old=>Object.keys(old.values).length));
  return commonPositions(recent).length>=Math.max(1,Math.ceil(best/2)) ? recent : [point];
}

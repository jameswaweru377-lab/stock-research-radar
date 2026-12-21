import {holdingMarketQuote} from "./portfolio-holdings-market";
import type {DelayedPortfolioMark} from "./portfolio-delayed";
import type {Holding} from "./personal-holdings";
import {marketSessionDate} from "./studio/market-session";

export type PortfolioValueObservation={session:string;cohort:string;evidence:string;at:number;cents:number};
const maxPoints=120;

export function portfolioValueObservation(rows:readonly Holding[],marks:Readonly<Record<string,DelayedPortfolioMark>>,now:number):PortfolioValueObservation|null {
  let session="",total=0;
  const cohort:string[]=[];
  const evidence:string[]=[];
  for (const row of rows) {
    const quote=holdingMarketQuote(row,marks,now);
    if (!quote) continue;
    const day=marketSessionDate(new Date(quote.mark.asOf));
    if (!day || (session&&day!==session)) return null;
    session=day;
    total+=quote.valueCents;
    cohort.push(JSON.stringify([row.account,row.label,quote.shares]));
    evidence.push(JSON.stringify([row.label,quote.mark.asOf,quote.mark.price]));
  }
  const cents=Math.round(total);
  return session&&Number.isSafeInteger(cents) ? {
    session,cohort:JSON.stringify(cohort.sort()),evidence:JSON.stringify(evidence.sort()),at:now,cents,
  } : null;
}

export function advancePortfolioValueSeries(
  prior:readonly PortfolioValueObservation[],point:PortfolioValueObservation|null,
):readonly PortfolioValueObservation[] {
  if (!point) return prior.length ? [] : prior;
  const last=prior.at(-1);
  if (!last || point.session!==last.session || point.cohort!==last.cohort || point.at<last.at) return [point];
  if (point.evidence===last.evidence) return prior;
  if (point.at===last.at) return [...prior.slice(0,-1),point];
  return [...prior.slice(1-maxPoints),point];
}

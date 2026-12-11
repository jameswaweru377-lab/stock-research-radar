import type { ActualInvestment } from "../actual-investment";
import { holdingShares, valueInvestment } from "../investment-valuation";
import { marketSessionDate, marketSessionOpen } from "../studio/market-session";
import type { ChartPoint } from "../studio/workspace-evidence";
import type { AlpacaQuote } from "./alpaca";
import { currentSessionQuote } from "./session-quote";

type Holding = Pick<ActualInvestment["holdings"][number], "ticker" | "shares_displayed">;
type Observation = ChartPoint & { change: number; returnPercent: number; oldestTradeAt: string };
export type InvestmentSession = { date: string | null; holdingsKey: string; observations: Observation[] };
type Session = InvestmentSession;

export function parseInvestmentSession(raw:string|null,holdingsKey:string,now:Date):Session|null{
 if(!raw||raw.length>200_000||!holdingsKey)return null;
 let value:unknown;try{value=JSON.parse(raw);}catch{return null;}
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const record=value as Record<string,unknown>,date=marketSessionDate(now);
 if(!date)return null;
 const storedDate=typeof record.date==="string"?record.date:"";
 const dayNumber=(value:string)=>Date.parse(value+"T00:00:00Z");
 const ageDays=(dayNumber(date)-dayNumber(storedDate))/86_400_000;
 if(!Number.isFinite(ageDays)||ageDays<0||ageDays>7||record.holdingsKey!==holdingsKey||!Array.isArray(record.observations)||record.observations.length>400)return null;
 let previous=-Infinity;
 const observations:Observation[]=[];
 for(const item of record.observations){
  if(!item||typeof item!=="object"||Array.isArray(item))return null;
  const row=item as Record<string,unknown>,time=typeof row.date==="string"?Date.parse(row.date):NaN,oldest=typeof row.oldestTradeAt==="string"?Date.parse(row.oldestTradeAt):NaN;
  if(!Number.isFinite(time)||time<=previous||time>now.valueOf()+60_000||marketSessionDate(new Date(time))!==storedDate||
     !Number.isFinite(oldest)||oldest>time||marketSessionDate(new Date(oldest))!==storedDate||
     typeof row.value!=="number"||!Number.isFinite(row.value)||row.value<0||
     typeof row.change!=="number"||!Number.isFinite(row.change)||
     typeof row.returnPercent!=="number"||!Number.isFinite(row.returnPercent))return null;
  previous=time;observations.push({date:new Date(time).toISOString(),value:row.value,change:row.change,returnPercent:row.returnPercent,oldestTradeAt:new Date(oldest).toISOString()});
 }
 return {date:storedDate,holdingsKey,observations};
}

export function investmentSessionHoldingsKey(holdings: ActualInvestment["holdings"]) {
  return JSON.stringify(holdings.map(row => [row.ticker, holdingShares(row)]).sort((a, b) =>
    JSON.stringify(a).localeCompare(JSON.stringify(b))));
}

export function appendInvestmentObservation(session: Session | null, holdingsKey: string,
  quotes: Record<string, AlpacaQuote>, checkedAt: Date): Session {
  const date = marketSessionDate(checkedAt);
  const base = session?.date === date && session.holdingsKey === holdingsKey
    ? session
    : { date, holdingsKey, observations: [] };
  if (!marketSessionOpen(checkedAt)) return base;
  const holdings: Holding[] = (JSON.parse(holdingsKey) as [Holding["ticker"], Holding["shares_displayed"]][]).map(
    ([ticker, shares_displayed]) => ({ ticker, shares_displayed }));
  if (!holdings.length) return base;
  // A portfolio mark can use each holding's latest trade from today even when
  // one stock trades infrequently on IEX. Preserve the oldest trade timestamp.
  const validQuotes = Object.fromEntries(Object.entries(quotes).filter(([symbol, quote]) => {
    const current=currentSessionQuote(quote,symbol,checkedAt,Infinity);
    return current?.status==="current"&&current.session==="regular"&&current.feed==="iex"&&current.priceKind==="last-trade";
  }));
  const { total, dailyChange, dailyReturn, positions } = valueInvestment(holdings, validQuotes);
  if (total === null || dailyChange === null || dailyReturn === null ||
    ![total, dailyChange, dailyReturn].every(Number.isFinite)) return base;
  const last = base.observations.at(-1);
  const ms = checkedAt.valueOf();
  if (last && Date.parse(last.date) >= ms) return base;
  const sameMinute = last && Math.floor(Date.parse(last.date) / 60_000) === Math.floor(ms / 60_000);
  const oldestTradeAt = new Date(Math.min(...positions.map(position => Date.parse(position.asOf ?? "")))).toISOString();
  const observation = {
    date: checkedAt.toISOString(), value: total, change: dailyChange, returnPercent: dailyReturn, oldestTradeAt,
  };
  const previous = sameMinute ? base.observations.slice(0, -1) : base.observations;
  return { ...base, observations: [...previous, observation].slice(-400) };
}

export function investmentSessionReading(session: Session | null, holdingsKey: string, now: Date) {
  const date=marketSessionDate(now);
  const open=marketSessionOpen(now);
  const points=session?.holdingsKey===holdingsKey&&session.observations.length&&
    (session.date===date||!open||!session.observations.some(point=>marketSessionDate(new Date(point.date))===date))
    ?session.observations:[];
  const isCurrentSession=Boolean(points.length&&session?.date===date);
  return {points,latest:points.at(-1)??null,open,isCurrentSession};
}

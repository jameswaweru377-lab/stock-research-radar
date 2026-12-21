import {lastCompletedSipSession,marketSessionDate,marketSessionOpen,previousMarketSessionDate} from "./studio/market-session";

export const portfolioQuoteRefreshMs = 60_000;
const delayMs = 15 * portfolioQuoteRefreshMs;
const maxAgeMs = 20 * portfolioQuoteRefreshMs;
export const portfolioQuoteMaxSymbols = 30;
const ticker = /^[A-Z][A-Z0-9.-]{0,9}$/;
export type DelayedPortfolioMark = {price:number; asOf:string; dayChangeBps?:number; previousClose?:number};

export function canRefreshPortfolioQuotes(now:number) {
  return marketSessionOpen(new Date(now - delayMs));
}
export function exactHoldingTicker(label:string) {
  return ticker.test(label) ? label : null;
}
export function holdingQuoteSymbols(labels:readonly string[]) {
  return [...new Set(labels.filter(label=>exactHoldingTicker(label) !== null))].sort().slice(0,portfolioQuoteMaxSymbols);
}
export function isCurrentPortfolioMark(mark:DelayedPortfolioMark,now:number) {
  const timestamp = Date.parse(mark.asOf);
  const age = now - timestamp;
  return Number.isFinite(mark.price) && mark.price > 0 && age >= delayMs && age <= maxAgeMs
    && marketSessionOpen(new Date(timestamp))
    && marketSessionDate(new Date(timestamp)) === marketSessionDate(new Date(now-delayMs));
}
export function selectDelayedMark(evidence:unknown,now:number):DelayedPortfolioMark | null {
  if (!evidence || typeof evidence !== "object") return null;
  const {feed,latestTrade} = evidence as {feed?:unknown;latestTrade?:unknown};
  if (feed !== "delayed_sip" || !latestTrade || typeof latestTrade !== "object") return null;
  const {price,asOf,session} = latestTrade as {price?:unknown;asOf?:unknown;session?:unknown};
  if (session !== "regular" || typeof price !== "number" || typeof asOf !== "string") return null;
  const mark={price,asOf};
  return isCurrentPortfolioMark(mark,now) ? mark : null;
}

export const portfolioCloseRefreshMs=5*portfolioQuoteRefreshMs;
export type PortfolioCompletedChange={session:string;changes:Record<string,number>;source:string;adjustmentMethod:"split"};
export type PortfolioMarketDay={kind:"live"|"completed";session:string;changes:Readonly<Record<string,number>>;source:string};

export function isRecentPortfolioClose(session:string,now:number){
  const last=lastCompletedSipSession(new Date(now));
  if(!last)return false;
  // Keep the last published session visible briefly while the new close is being published.
  return session===last||session===previousMarketSessionDate(new Date(last+"T17:00:00Z"));
}

export function portfolioMarketDay(reading:{now:number;marks:Record<string,DelayedPortfolioMark>;completed?:PortfolioCompletedChange}):PortfolioMarketDay|null{
  const {now,marks,completed}=reading;
  const session=marketSessionDate(new Date(now-delayMs));
  if(session&&canRefreshPortfolioQuotes(now)){
    const changes=Object.fromEntries(Object.entries(marks).flatMap(([symbol,mark])=>
      Number.isSafeInteger(mark.dayChangeBps)&&isCurrentPortfolioMark(mark,now) ? [[symbol,mark.dayChangeBps!]] : []));
    if(Object.keys(changes).length)return {kind:"live",session,changes,source:"Alpaca delayed SIP"};
  }
  return completed&&isRecentPortfolioClose(completed.session,now)?
    {kind:"completed",session:completed.session,changes:completed.changes,source:completed.source}:null;
}

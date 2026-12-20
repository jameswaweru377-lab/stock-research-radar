import {marketSessionDate,marketSessionOpen} from "./studio/market-session";

export const portfolioQuoteRefreshMs = 60_000;
const delayMs = 15 * portfolioQuoteRefreshMs;
const maxAgeMs = 20 * portfolioQuoteRefreshMs;
export const portfolioQuoteMaxSymbols = 30;
const ticker = /^[A-Z][A-Z0-9.-]{0,9}$/;
export type DelayedPortfolioMark = {price:number; asOf:string; dayChangeBps?:number};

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

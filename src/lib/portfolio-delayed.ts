import {businessKinds,type BusinessKind} from "./business-color";
import {lastCompletedSipSession,marketSessionDate,marketSessionOpen,previousMarketSessionDate} from "./studio/market-session";

export const portfolioQuoteRefreshMs = 60_000;
const delayMs = 15 * portfolioQuoteRefreshMs;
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
/** The latest regular-session trade of the running delayed session, however long ago a thinly traded stock last traded. */
export function isCurrentPortfolioMark(mark:DelayedPortfolioMark,now:number) {
  const timestamp = Date.parse(mark.asOf);
  const age = now - timestamp;
  return Number.isFinite(mark.price) && mark.price > 0 && age >= delayMs && canRefreshPortfolioQuotes(now)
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
/** closes: the completed session's split-adjusted closes, used to value holdings while no delayed session is running. */
export type PortfolioSessionClose={close:number;previousClose?:number};
export type PortfolioCompletedChange={session:string;changes:Record<string,number>;closes?:Record<string,PortfolioSessionClose>;source:string;adjustmentMethod:"split"};
export type PortfolioMarketDay={kind:"live"|"completed";session:string;changes:Readonly<Record<string,number>>;source:string;retainedAsOf?:Readonly<Record<string,string>>;completedFallback?:PortfolioCompletedChange};

export function isRecentPortfolioClose(session:string,now:number){
  const last=lastCompletedSipSession(new Date(now));
  if(!last)return false;
  // Keep the last published session visible briefly while the new close is being published.
  return session===last||session===previousMarketSessionDate(new Date(last+"T17:00:00Z"));
}

export type PortfolioObservedMove={dayChangeBps:number;asOf:string};
export type PortfolioSessionMoves={key:string;session:string;moves:Readonly<Record<string,PortfolioObservedMove>>};

export function activeDelayedSession(now:number){
  return canRefreshPortfolioQuotes(now) ? marketSessionDate(new Date(now-delayMs)) : null;
}

export function retainPortfolioSessionMoves(
  previous:PortfolioSessionMoves|undefined,key:string,marks:Readonly<Record<string,DelayedPortfolioMark>>,now:number,
):PortfolioSessionMoves|undefined {
  const session=activeDelayedSession(now);
  if (!key || !session) return;
  const moves:Record<string,PortfolioObservedMove>=previous?.key===key&&previous.session===session ? {...previous.moves} : {};
  for (const symbol of key.split(",")) {
    const mark=Object.hasOwn(marks,symbol) ? marks[symbol] : undefined;
    if (!mark || mark.dayChangeBps===undefined || !Number.isSafeInteger(mark.dayChangeBps) || !isCurrentPortfolioMark(mark,now)) continue;
    if (!moves[symbol] || Date.parse(mark.asOf)>=Date.parse(moves[symbol].asOf)) {
      moves[symbol]={dayChangeBps:mark.dayChangeBps,asOf:mark.asOf};
    }
  }
  return Object.keys(moves).length ? {key,session,moves} : undefined;
}

export function portfolioMarketDay(
  reading:{now:number;key?:string;marks:Record<string,DelayedPortfolioMark>;completed?:PortfolioCompletedChange;sessionMoves?:PortfolioSessionMoves},
  {includeRetained=false}:{includeRetained?:boolean}={},
):PortfolioMarketDay|null{
  const {now,marks,completed,sessionMoves,key}=reading;
  const verifiedClose=completed&&isRecentPortfolioClose(completed.session,now) ? completed : undefined;
  const session=activeDelayedSession(now);
  if(session){
    const changes=Object.fromEntries(Object.entries(marks).flatMap(([symbol,mark])=>
      Number.isSafeInteger(mark.dayChangeBps)&&isCurrentPortfolioMark(mark,now) ? [[symbol,mark.dayChangeBps!]] : []));
    const retainedAsOf:Record<string,string>={};
    if(includeRetained&&sessionMoves&&sessionMoves.key===key&&sessionMoves.session===session){
      for (const [symbol,move] of Object.entries(sessionMoves.moves)) {
        if(Object.hasOwn(changes,symbol)||Date.parse(move.asOf)>now-delayMs) continue;
        changes[symbol]=move.dayChangeBps;
        retainedAsOf[symbol]=move.asOf;
      }
    }
    if(Object.keys(changes).length) return {
      kind:"live",session,changes,source:"Alpaca delayed SIP",
      ...(Object.keys(retainedAsOf).length ? {retainedAsOf} : {}),
      ...(includeRetained&&verifiedClose&&verifiedClose.session<session ? {completedFallback:verifiedClose} : {}),
    };
  }

  return verifiedClose ? {kind:"completed",session:verifiedClose.session,changes:verifiedClose.changes,source:verifiedClose.source} : null;
}

/** Classifications are display-only and must be among the requested exact tickers and known business categories. */
export function decodePortfolioBusinessGroups(value:unknown,key:string):Record<string,BusinessKind>|undefined {
  if(!value||typeof value!=="object"||Array.isArray(value))return undefined;
  const requested=new Set(key.split(","));
  return Object.fromEntries(Object.entries(value).flatMap(([symbol,kind])=>
    requested.has(symbol)&&typeof kind==="string"&&Object.hasOwn(businessKinds,kind)?[[symbol,kind as BusinessKind]]:[]));
}

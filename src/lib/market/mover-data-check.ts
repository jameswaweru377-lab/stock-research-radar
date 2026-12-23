import type {MarketMover} from "./alpaca-movers";

/**
 * Moves that are more likely a data problem than a real trade (for example a reverse split the feed did not
 * adjust, a stock returning from a long halt, or a stale previous close): huge moves on little money traded,
 * or moves so big that real ones almost never happen in one day. Hidden by default on Movers; never deleted.
 */
export function likelyDataError(row:Pick<MarketMover,"percentChange"|"price"|"turnover">&{name?:string}):string|null{
 const pct=row.percentChange,traded=row.turnover??0;
 if(!Number.isFinite(pct))return "the move could not be worked out";
 const previous=row.price/(1+pct/100);
 if(pct>=1000)return "a rise of more than 10× in one day is almost always a price-data problem (often an unadjusted reverse split)";
 if(pct<=-95)return "a fall of 95% or more in one day is almost always a price-data problem (often an unadjusted split)";
 if(pct>=300&&previous<0.1)return "the previous close was under 10 cents, so the change is not comparable";
 if(pct>=300&&traded<5e6)return "a rise of more than 4× on under $5M traded is more likely a data problem than a real move";
 if(pct<=-80&&traded<5e6)return "a fall of 80% or more on under $5M traded is more likely a data problem than a real move";
 // Plain (not 2×/3×/inverse) ETFs and funds almost never move 50%+ in a day. When one does on little money traded,
 // the previous close is usually missing or stale (new listings often start from a placeholder price).
 if(pct>=50&&traded<5e6&&/\b(ETF|ETN|fund|trust)\b/i.test(row.name??"")&&!/\b(2X|3X|-?[1-3]X|leveraged|ultra|bull|bear|inverse|short)\b/i.test(row.name??""))return "a plain fund rising 50% or more on little money traded usually means a missing or stale previous close";
 // The same for a plain fund falling 25% or more: a closed-end fund or ETF tracks a basket, so on little money traded
 // such a fall is usually one odd trade (Korea Fund −32% on a single 100-share print), not the basket's move.
 if(pct<=-25&&traded<5e6&&/\b(ETF|ETN|fund|trust)\b/i.test(row.name??"")&&!/\b(2X|3X|-?[1-3]X|leveraged|ultra|bull|bear|inverse|short)\b/i.test(row.name??""))return "a plain fund falling 25% or more on little money traded is usually one odd trade, not the fund's real move";
 return null;
}

/** Ordinary shares worth a dollar or more: no warrants, rights or units. */
export const ordinaryMover=(row:Pick<MarketMover,"symbol"|"name"|"price"|"securityType">)=>row.price>=1&&
 !/\b(warrants?|rights?|units?)\b/i.test(row.name)&&(row.securityType==="common-stock"||!/[.\-](W|WS|R|RT|U)$/.test(row.symbol));

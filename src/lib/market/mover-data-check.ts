import type {MarketMover} from "./alpaca-movers";

/**
 * Moves that are more likely a data problem than a real trade (for example a reverse split the feed did not
 * adjust, a stock returning from a long halt, or a stale previous close): huge moves on little money traded,
 * or moves so big that real ones almost never happen in one day. Hidden by default on Movers; never deleted.
 */
export function likelyDataError(row:Pick<MarketMover,"percentChange"|"price"|"turnover">):string|null{
 const pct=row.percentChange,traded=row.turnover??0;
 if(!Number.isFinite(pct))return "the move could not be worked out";
 const previous=row.price/(1+pct/100);
 if(pct>=1000)return "a rise of more than 10× in one day is almost always a price-data problem (often an unadjusted reverse split)";
 if(pct<=-95)return "a fall of 95% or more in one day is almost always a price-data problem (often an unadjusted split)";
 if(pct>=300&&previous<0.1)return "the previous close was under 10 cents, so the change is not comparable";
 if(pct>=300&&traded<5e6)return "a rise of more than 4× on under $5M traded is more likely a data problem than a real move";
 if(pct<=-80&&traded<5e6)return "a fall of 80% or more on under $5M traded is more likely a data problem than a real move";
 return null;
}

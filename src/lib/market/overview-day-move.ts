import type {AlpacaMarketEvidence} from "./alpaca";
import type {DisplayQuote} from "./display-quote";
import type {SessionQuote} from "./session-quote";
import {displaySessionChange} from "./display-session-change";
import {lastCompletedSipSession,marketSessionState,marketSessionTradingDate,previousMarketSessionDate} from "../studio/market-session";

export type OverviewDayMove={
 session:string;delta:number;percent:number;previousClose:number;previousCloseAsOf:string;
 referenceLabel:string;description:string;
};

/** One return for the stock headline and 1D card. Live evidence never borrows a
 * denominator or numerator from the separately plotted split-adjusted history. */
export function overviewDayMove(quote:SessionQuote|null|undefined,snapshot:AlpacaMarketEvidence|null|undefined,completed:DisplayQuote|null|undefined,checkedAt:number):OverviewDayMove|null{
 if(quote?.status==="current"){
  const trade=snapshot?.latestTrade,prior=snapshot?.previousDailyBar;
  const feed=snapshot?.feed==="IEX"?"iex":snapshot?.feed;
  if(quote.priceKind!=="last-trade"||!trade||trade.status!=="current"||trade.price!==quote.price||trade.asOf!==quote.asOf||
     !prior||prior.status!=="historical"||prior.close!==quote.previousClose||prior.asOf!==quote.previousCloseAsOf||feed!==quote.feed)return null;
  const change=displaySessionChange(quote.price,quote.asOf,feed,quote),session=marketSessionTradingDate(new Date(quote.asOf));
  if(!change||!session)return null;
  const venue=feed==="iex"?"IEX":"Delayed SIP";
  return {session,...change,previousClose:prior.close,previousCloseAsOf:prior.asOf,referenceLabel:venue+" prior close",
   description:"1-day return: "+venue+" trade vs. the previous regular close from the same feed."};
 }
 // A completed close is a valid historical display, not a substitute for a
 // missing change during an open, extended or overnight trading session.
 const now=new Date(checkedAt);
 if(!completed||completed.change==null||completed.changePercent==null||!Number.isFinite(completed.change)||!Number.isFinite(completed.changePercent)||
    (checkedAt>0&&(marketSessionState(now)!=="closed"||completed.date!==lastCompletedSipSession(now))))return null;
 const previousClose=completed.price-completed.change;
 const previousCloseAsOf=previousMarketSessionDate(new Date(completed.date+"T17:00:00Z"));
 if(!previousCloseAsOf||!Number.isFinite(previousClose)||previousClose<=0)return null;
 return {session:completed.date,delta:completed.change,percent:completed.changePercent,previousClose,previousCloseAsOf,
  referenceLabel:"SIP prior close",description:"1-day return: completed split-adjusted SIP session, "+completed.date+"."};
}

/** Moves the headline to a newer IEX stream trade (the feed the full chart streams), measured against the
 * snapshot's own IEX previous close. Null keeps the snapshot: other feeds, older trades or another session. */
export function streamTradeDayMove(move:OverviewDayMove|null|undefined,trade:{p:number;t:string}|null|undefined,snapshotAt:string|null|undefined){
 if(!move||!trade||move.referenceLabel!=="IEX prior close"||!Number.isFinite(trade.p)||trade.p<=0)return null;
 const at=Date.parse(trade.t),seen=Date.parse(snapshotAt??"");
 if(!Number.isFinite(at)||(Number.isFinite(seen)&&at<=seen)||marketSessionTradingDate(new Date(at))!==move.session)return null;
 return {...move,price:trade.p,at:trade.t,delta:trade.p-move.previousClose,percent:(trade.p/move.previousClose-1)*100};
}

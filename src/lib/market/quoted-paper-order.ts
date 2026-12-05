import {approveOrder,parseShares,proposeOrder,paperLimits,shareScale,shareValueCents,type Outcome,type Portfolio,type Proposal} from "../paper-portfolio";
import {normalizeSymbol} from "../data/symbol";
import {researchProfiles} from "../data/seed";
import {currentSessionQuote,type SessionQuote} from "./session-quote";
const fail=(error:string):Outcome<never>=>({ok:false,error});
function quotePrice(symbol:string,quote:SessionQuote|undefined,now:Date){
 if(!quote)return null;
 const validated=currentSessionQuote({...quote,symbol},symbol,now);
 if(!validated||validated.status!=="current"||validated.session!=="regular"||validated.feed!=="iex"||validated.priceKind!=="last-trade")return null;
 const cents=Math.round(validated.price*100);
 return Number.isSafeInteger(cents)&&cents>0&&cents<=paperLimits.maxPriceCents?cents:null;
}
export function prepareQuotedPaperOrder(portfolio:Portfolio,rawSymbol:string,side:"buy"|"sell",quantityText:string,quote:SessionQuote|undefined,now:Date):Outcome<Proposal>{
 const symbol=normalizeSymbol(rawSymbol),quantity=parseShares(quantityText);
 if(!symbol||quantity===null)return fail("Enter a valid ticker and positive share quantity with up to four decimal places.");
 const priceCents=quotePrice(symbol,quote,now);
 if(priceCents===null)return fail("A fresh regular-session IEX trade is required. Extended, delayed, indicative or stale prices cannot authorize a paper order.");
 const sector=portfolio.positions.find(p=>p.symbol===symbol)?.sector??researchProfiles.find(p=>p.symbol===symbol)?.sector??"Other";
 return proposeOrder(portfolio,{symbol,side,quantity,priceCents,sector,feeCents:0});
}
export function confirmQuotedPaperOrder(portfolio:Portfolio,proposal:Proposal,quote:SessionQuote|undefined,now:Date):Outcome<Portfolio>{
 const price=quotePrice(proposal.order.symbol,quote,now);
 if(price===null||price!==proposal.order.priceCents)return fail("The current quote is missing, expired or changed. Review the new price before confirming.");
 return approveOrder(portfolio,proposal,now.toISOString());
}
export function quotedPaperEquity(portfolio:Portfolio,quotes:Record<string,SessionQuote>,now:Date):number|null{
 let cents=portfolio.cashCents;
 for(const holding of portfolio.positions){
  const price=quotePrice(holding.symbol,quotes[holding.symbol],now);
  if(price===null)return null;
  cents+=shareValueCents(holding.quantity,price);
 }
 return Number.isSafeInteger(cents)&&cents>=0?cents:null;
}

/** Largest simulated quantity accepted by the current ledger controls. Never bypass a risk check. */
export function maximumQuotedPurchase(portfolio:Portfolio,rawSymbol:string,quote:SessionQuote|undefined,now:Date):number|null {
 const symbol=normalizeSymbol(rawSymbol);
 if(!symbol)return null;
 const price=quotePrice(symbol,quote,now);
 if(price===null)return null;
 const held=portfolio.positions.find(p=>p.symbol===symbol);
 const remainingUnits=paperLimits.maxShares*shareScale-Math.round((held?.quantity??0)*shareScale);
 let lo=Math.max(1,Math.ceil(shareScale/(2*price)));
 let hi=Math.min(remainingUnits,Math.floor((portfolio.cashCents+0.4999)*shareScale/price));
 let best=0;
 while(lo<=hi){
  const units=Math.floor((lo+hi)/2);
  const proposal=prepareQuotedPaperOrder(portfolio,symbol,"buy",String(units/shareScale),quote,now);
  if(proposal.ok){best=units;lo=units+1;}else hi=units-1;
 }
 return best/shareScale;
}

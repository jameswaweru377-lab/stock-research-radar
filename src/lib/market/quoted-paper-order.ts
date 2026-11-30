import {approveOrder,parseShares,proposeOrder,paperLimits,type Outcome,type Portfolio,type Proposal} from "../paper-portfolio";
import {normalizeSymbol} from "../data/symbol";
import {researchProfiles} from "../data/seed";
import {currentSessionQuote,type SessionQuote} from "./session-quote";
const fail=(error:string):Outcome<never>=>({ok:false,error});
function quotePrice(symbol:string,quote:SessionQuote|undefined,now:Date){
 if(!quote)return null;
 const validated=currentSessionQuote({...quote,symbol},symbol,now);
 if(!validated)return null;
 const cents=Math.round(validated.price*100);
 return Number.isSafeInteger(cents)&&cents>0&&cents<=paperLimits.maxPriceCents?cents:null;
}
export function prepareQuotedPaperOrder(portfolio:Portfolio,rawSymbol:string,side:"buy"|"sell",quantityText:string,quote:SessionQuote|undefined,now:Date):Outcome<Proposal>{
 const symbol=normalizeSymbol(rawSymbol),quantity=parseShares(quantityText);
 if(!symbol||quantity===null)return fail("Enter a valid ticker and positive whole-share quantity.");
 const priceCents=quotePrice(symbol,quote,now);
 if(priceCents===null)return fail("A fresh regular-session IEX quote is required. No historical or estimated price is substituted.");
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
  cents+=price*holding.quantity;
 }
 return Number.isSafeInteger(cents)&&cents>=0?cents:null;
}

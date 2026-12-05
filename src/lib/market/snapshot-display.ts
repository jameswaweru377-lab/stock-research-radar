import type {AlpacaMarketEvidence} from "./alpaca";
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const number=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v);
const positive=(v:unknown)=>number(v)&&v>0;
const nonnegative=(v:unknown)=>v===null||number(v)&&v>=0;
const stamp=(v:unknown):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v));
const observationSessions=["regular","pre-market","after-hours","overnight","outside"];
const observed=(value:unknown,retrievedAt:string,bar=false):value is Record<string,unknown>=>record(value)&&stamp(value.asOf)&&Date.parse(value.asOf)<=Date.parse(retrievedAt)&&
 [...observationSessions,...(bar?["daily aggregate"]:[])].includes(String(value.session))&&
 ["current","stale",...(bar?["partial","historical"]:[])].includes(String(value.status));
/** Client-side checks retain source provenance and validate overnight midpoints separately from delayed trades. */
export function marketSnapshotEvidence(value:unknown,symbol:string):AlpacaMarketEvidence|null{
 if(!record(value)||value.symbol!==symbol||!record(value.marketEvidence))return null;
 const e=value.marketEvidence;
 const sourceByFeed={IEX:"Alpaca IEX snapshot",delayed_sip:"Alpaca consolidated delayed SIP snapshot",overnight:"Alpaca overnight indicative snapshot"};
 if(typeof e.feed!=="string"||!Object.hasOwn(sourceByFeed,e.feed)||e.source!==sourceByFeed[e.feed as keyof typeof sourceByFeed]||
   e.currency!=="USD"||e.adjustmentMethod!=="raw"||!stamp(e.retrievedAt))return null;
 const rawTrade=e.latestTrade,t=rawTrade===null?null:record(rawTrade)?rawTrade:null;
 if(rawTrade!==null&&(!t||!observed(t,e.retrievedAt)||!positive(t.price)||!nonnegative(t.size)))return null;
 const rawQuote=e.latestQuote,q=rawQuote===null?null:record(rawQuote)?rawQuote:null;
 if(rawQuote!==null&&(!q||!observed(q,e.retrievedAt)||![q.bid,q.ask,q.bidSize,q.askSize,q.spread,q.spreadPercent].every(nonnegative)||
   !["shares","round lots"].includes(String(q.sizeUnit))))return null;
 if(value.priceKind==="indicative-midpoint"){
  if((e.feed!=="overnight"&&e.feed!=="delayed_sip")||!q)return null;
  if(!positive(q.bid)||!positive(q.ask))return null;
  const bidValue=q.bid as number,askValue=q.ask as number,headlinePrice=value.price as number;
  if(askValue<bidValue||q.asOf!==value.asOf||!positive(value.price)||
    Math.abs((bidValue/2+askValue/2)-headlinePrice)>0.000001)return null;
 }else if(!t||t.price!==value.price||t.asOf!==value.asOf)return null;
 for(const b of [e.minuteBar,e.dailyBar,e.previousDailyBar]){
  if(b!==null&&(!observed(b,e.retrievedAt,true)||![b.open,b.high,b.low,b.close].every(positive)||![b.volume,b.vwap,b.tradeCount].every(nonnegative)))return null;
 }
 return e as unknown as AlpacaMarketEvidence;
}

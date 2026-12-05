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
/** Client-side checks retain the server snapshot provenance; no derived return or current-price substitution. */
export function marketSnapshotEvidence(value:unknown,symbol:string,extended = false):AlpacaMarketEvidence|null{
  if(!record(value)||value.symbol!==symbol||!record(value.marketEvidence))return null;
  const e=value.marketEvidence;
  const correctSource = (e.feed === "IEX" && e.source === "Alpaca IEX snapshot") ||
    (extended && e.feed === "delayed_sip" && e.source === "Alpaca delayed SIP snapshot");
  if(!correctSource||e.currency!=="USD"||e.adjustmentMethod!=="raw"||!stamp(e.retrievedAt))return null;
  const t=e.latestTrade;
  if(!observed(t,e.retrievedAt)||!positive(t.price)||t.price!==value.price||t.asOf!==value.asOf||!nonnegative(t.size))return null;
  const q=e.latestQuote;
  if(q!==null&&(!observed(q,e.retrievedAt)||![q.bid,q.ask,q.bidSize,q.askSize,q.spread,q.spreadPercent].every(nonnegative)||!["shares","round lots"].includes(String(q.sizeUnit))))return null;
  for(const b of [e.minuteBar,e.dailyBar,e.previousDailyBar]){
    if(b!==null&&(!observed(b,e.retrievedAt,true)||![b.open,b.high,b.low,b.close].every(positive)||![b.volume,b.vwap,b.tradeCount].every(nonnegative)))return null;
  }
  return e as unknown as AlpacaMarketEvidence;
}

import type { AlpacaQuote } from "./alpaca";
import { currentSessionQuote } from "./session-quote";
import type { StrongDayRow } from "./strong-but-down";
import { marketSessionDate, marketSessionOpen, marketSessionState, previousMarketSessionDate } from "../studio/market-session";

export const STRONG_LIVE_LIMIT=300;
export const STRONG_LIVE_REFRESH_MS=60_000;
const MAX_READING_AGE=150_000;
type StrongFeed="iex"|"delayed_sip";
export type StrongLiveRow=StrongDayRow&{asOf:string;feed:StrongFeed;priorAsOf:string};
export type StrongLiveReading={session:string|null;universeSession:string;checkedAt:string;total:number;requested:number;covered:number;feeds:StrongFeed[];up:StrongLiveRow[];down:StrongLiveRow[]};

const validSymbol=(x:string)=>/^[A-Z][A-Z0-9.-]{0,9}$/.test(x);
const unique=(symbols:readonly string[])=>[...new Set(symbols.filter(validSymbol))];
export const limitStrongSymbols=(symbols:readonly string[])=>unique(symbols).sort().slice(0,STRONG_LIVE_LIMIT);
const dateOk=(day:string)=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day+"T00:00:00Z"))&&new Date(day+"T00:00:00Z").toISOString().slice(0,10)===day;
const ageLimit=(feed:StrongFeed)=>feed==="iex"?15*60_000:20*60_000;

export function strongLiveMoves(universe:readonly string[],asked:readonly string[],quotes:Record<string,AlpacaQuote>,now:Date,universeSession:string):StrongLiveReading{
 const today=marketSessionDate(now),session=marketSessionOpen(now)?today:null;
 const prior=session?previousMarketSessionDate(now):null,totalSet=new Set(unique(universe)),symbols=unique(asked).filter(s=>totalSet.has(s)).slice(0,STRONG_LIVE_LIMIT);
 const base={session,universeSession,checkedAt:now.toISOString(),total:totalSet.size,requested:symbols.length};
 const rows:StrongLiveRow[]=session&&prior&&typeof universeSession==="string"&&dateOk(universeSession)&&universeSession<session?symbols.flatMap(symbol=>{
  const quote=currentSessionQuote(Object.hasOwn(quotes,symbol)?quotes[symbol]:undefined,symbol,now);
  if(quote?.status!=="current"||quote.session!=="regular"||quote.priceKind!=="last-trade"||
     (quote.feed!=="iex"&&quote.feed!=="delayed_sip")||quote.changePercent==null||!quote.previousCloseAsOf||
     marketSessionDate(new Date(quote.previousCloseAsOf))!==prior||Date.parse(quote.previousCloseAsOf)>=Date.parse(quote.asOf))return [];
  return [{symbol,name:symbol,price:quote.price,percentChange:quote.changePercent,asOf:quote.asOf,feed:quote.feed,priorAsOf:quote.previousCloseAsOf}];
 }):[];
 const tie=(a:StrongLiveRow,b:StrongLiveRow)=>a.symbol.localeCompare(b.symbol);
 return {...base,covered:rows.length,feeds:[...new Set(rows.map(row=>row.feed))],
  up:rows.filter(r=>r.percentChange>0).sort((a,b)=>b.percentChange-a.percentChange||tie(a,b)).slice(0,5),
  down:rows.filter(r=>r.percentChange<0).sort((a,b)=>a.percentChange-b.percentChange||tie(a,b)).slice(0,5)};
}

/** A failed refresh must not leave a previous session or a stale rank looking current. */
export function strongLiveCurrent(reading:StrongLiveReading|null|undefined,now:Date):StrongLiveReading|null{
 if(!reading||!marketSessionOpen(now)||reading.session!==marketSessionDate(now)||!dateOk(reading.universeSession)||
    reading.universeSession>=reading.session!||!Number.isSafeInteger(reading.covered)||reading.covered<1||
    !Number.isSafeInteger(reading.requested)||reading.requested<reading.covered||reading.requested>STRONG_LIVE_LIMIT||
    !Number.isSafeInteger(reading.total)||reading.total<reading.requested)return null;
 const age=now.valueOf()-Date.parse(reading.checkedAt);
 if(!Number.isFinite(age)||age<0||age>MAX_READING_AGE||!Array.isArray(reading.feeds)||!reading.feeds.length||
    reading.feeds.some(feed=>feed!=="iex"&&feed!=="delayed_sip")||!Array.isArray(reading.up)||!Array.isArray(reading.down)||
    reading.up.length>5||reading.down.length>5||reading.up.length+reading.down.length>reading.covered)return null;
 for(const [side,rows] of [[1,reading.up],[-1,reading.down]] as const)for(const row of rows){
  if(!row||!validSymbol(row.symbol)||typeof row.name!=="string"||!Number.isFinite(row.price)||row.price<=0||
     !Number.isFinite(row.percentChange)||side*row.percentChange<=0||(row.feed!=="iex"&&row.feed!=="delayed_sip"))return null;
  if(!reading.feeds.includes(row.feed))return null;
  const at=new Date(row.asOf),elapsed=now.valueOf()-at.valueOf();
  if(!Number.isFinite(elapsed)||elapsed<0||elapsed>ageLimit(row.feed)||
     marketSessionState(at)!=="regular"||marketSessionDate(at)!==reading.session||
     marketSessionDate(new Date(row.priorAsOf))!==previousMarketSessionDate(now))return null;
 }
 return reading;
}

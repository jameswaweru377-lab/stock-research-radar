import type {AlertRow} from "./delivery";
import type {History,Snapshot} from "./engine";
import type {ExtendedRow} from "../market/extended-listings";

/** Price levels you set yourself. Each fires once: when a fresh completed-trade snapshot shows
 * the stock at or beyond the level, one alert goes out and the level is marked reached so it
 * never repeats. These are your own levels, never a buy or sell instruction. */
export type PriceLevel={symbol:string;price:number;direction:"above"|"below";hit?:string};
export const MAX_LEVELS=10;
const symbolOk=(s:unknown):s is string=>typeof s==="string"&&/^[A-Z][A-Z0-9.-]{0,9}$/.test(s);
const priceOk=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>0&&n<=1e6;
const dateOk=(s:unknown):s is string=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s);

/** Returns null when anything is malformed, so a bad save is refused rather than half-kept. */
export function parseLevels(input:unknown):PriceLevel[]|null{
 if(input===undefined)return [];
 if(!Array.isArray(input)||input.length>MAX_LEVELS)return null;
 const out:PriceLevel[]=[];
 for(const raw of input){
  if(!raw||typeof raw!=="object")return null;
  const l=raw as Record<string,unknown>;
  if(!symbolOk(l.symbol)||!priceOk(l.price)||(l.direction!=="above"&&l.direction!=="below")||(l.hit!==undefined&&!dateOk(l.hit)))return null;
  out.push({symbol:l.symbol,price:Math.round(l.price*10000)/10000,direction:l.direction,...(l.hit?{hit:l.hit}:{})});
 }
 return out;
}

const money=(n:number)=>"$"+(n>=1?n.toFixed(2):n.toFixed(4));
const delay=(phase:Snapshot["phase"])=>phase==="overnight"?"Overnight · BOATS":"15 min delayed";
const reachedText=(l:PriceLevel)=>l.direction==="above"?"at or above":"at or below";

export function levelKey(l:PriceLevel){return "level:"+l.symbol+":"+l.direction+":"+l.price;}

/** `current` must already be the fresh snapshot for the running phase (see engine.fresh). */
export function levelAlerts(levels:readonly PriceLevel[],current:Snapshot|undefined,history:History[]):{alerts:AlertRow[];reached:number[]}{
 const alerts:AlertRow[]=[],reached:number[]=[];
 if(!current)return {alerts,reached};
 const seen=new Set(history.map(h=>h.dedupe_key));
 const bySymbol=new Map<string,ExtendedRow>();
 for(const r of current.rows)if(symbolOk(r.symbol)&&priceOk(r.price))bySymbol.set(r.symbol,r);
 levels.forEach((l,i)=>{
  if(l.hit)return;
  const r=bySymbol.get(l.symbol);if(!r)return;
  if(l.direction==="above"?r.price<l.price:r.price>l.price)return;
  reached.push(i);
  const key=levelKey(l)+":"+current.session;
  if(seen.has(key))return;
  seen.add(key);
  alerts.push({kind:"watchlist-move",symbol:l.symbol,
   title:l.symbol+" "+reachedText(l)+" "+money(l.price),
   body:l.symbol+" traded at "+money(r.price)+" "+current.phase+", "+reachedText(l)+" your "+money(l.price)+" level. "+delay(current.phase)+". Your own level, not a buy or sell instruction. Have a look.",
   url:"/stocks/"+l.symbol,dedupe_key:key,
   data:{source:current.source,asOf:current.asOf,phase:current.phase,session:current.session,price:r.price,level:l.price,direction:l.direction,signal:"price-level"}});
 });
 return {alerts,reached};
}

/** Marks reached levels with the session date, so they stay listed but never fire again. */
export function markReached(levels:readonly PriceLevel[],reached:readonly number[],session:string):PriceLevel[]{
 const set=new Set(reached);
 return levels.map((l,i)=>set.has(i)&&!l.hit?{...l,hit:session}:l);
}

import type {AlertRow} from "./delivery";
import type {History} from "./engine";
import type {StoredMomentumEvent} from "../market/momentum-store.server";

/** Momentum Radar stage changes that reach the phone, in the radar's own words.
 * They describe what the scan saw; they are research signals, never buy instructions. */
const STAGES:Partial<Record<StoredMomentumEvent["stage"],string>>={
 "early-momentum":"early momentum",
 "confirmed-breakout":"a confirmed breakout",
 "momentum-reversal":"a momentum reversal",
};
export const MOMENTUM_PER_RUN=5;
const FRESH_MS=30*60000;
const symbolOk=(s:string)=>/^[A-Z][A-Z0-9.-]{0,9}$/.test(s);

export function momentumAlerts(now:Date,events:StoredMomentumEvent[],history:History[]):AlertRow[]{
 const seen=new Set(history.map(h=>h.dedupe_key)),out:AlertRow[]=[];
 const fresh=(t:string)=>{const age=now.valueOf()-Date.parse(t);return age>=0&&age<=FRESH_MS;};
 const ordered=[...events].sort((a,b)=>b.score-a.score||a.symbol.localeCompare(b.symbol));
 for(const e of ordered){
  const label=STAGES[e.stage];
  if(!label||!e.alertEligible||!symbolOk(e.symbol)||!fresh(e.createdAt)||!fresh(e.asOf))continue;
  const key="momentum:"+e.id;
  if(seen.has(key)||out.some(a=>a.symbol===e.symbol))continue;
  out.push({kind:"runner",symbol:e.symbol,title:e.symbol+": "+label,
   body:"Momentum Radar now shows "+label+" for "+e.symbol+" (score "+Math.round(e.score)+" of 100). Research signal from delayed data, not a buy instruction. Have a look.",
   url:"/stocks/"+e.symbol,dedupe_key:key,
   data:{source:"Momentum Radar",asOf:e.asOf,signal:"momentum",stage:e.stage,previousStage:e.previousStage,score:e.score}});
  seen.add(key);
  if(out.length>=MOMENTUM_PER_RUN)break;
 }
 return out;
}

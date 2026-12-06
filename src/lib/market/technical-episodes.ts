import type {Direction,SignalStage} from "./technical-signals";
export type EpisodeObservation={at:number;direction:Direction|null;stage:SignalStage;price:number;invalidation:number|null;eligible:boolean};
type Episode={id:string;direction:Direction;openedAt:number;invalidation:number;stage:SignalStage;confirmedBars:number;entered:boolean;neutralBars:number};
export type EpisodeState={lastAt:number|null;cooldownUntil:number;active:Episode|null};
export type EpisodeEvent={id:string;episodeId:string;at:number;kind:"opened"|"promoted"|"entry"|"invalidated"|"expired";direction:Direction;stage:SignalStage;invalidation:number};
const ranks:Record<SignalStage,number>={none:0,early:1,developing:2,confirmed:3,strong:4};
const MINUTE=60000;
export const initialEpisodeState=():EpisodeState=>({lastAt:null,cooldownUntil:0,active:null});
/** Pure append-only lifecycle. Persist state and event IDs together when wiring an external store. */
export function advanceEpisode(previous:EpisodeState,o:EpisodeObservation):{state:EpisodeState;events:EpisodeEvent[]}{
 const events:EpisodeEvent[]=[];
 if(!Number.isFinite(o.at)||!Number.isFinite(o.price)||o.price<=0||previous.lastAt!==null&&o.at<=previous.lastAt)return {state:previous,events};
 const consecutive=previous.lastAt!==null&&o.at-previous.lastAt===MINUTE;
 let active=previous.active?{...previous.active}:null,cooldownUntil=previous.cooldownUntil;
 const emit=(kind:EpisodeEvent["kind"],e:Episode)=>events.push({id:e.id+":"+kind+":"+o.at,episodeId:e.id,at:o.at,kind,direction:e.direction,stage:e.stage,invalidation:e.invalidation});
 if(active){
  const breached=active.direction==="bullish"?o.price<=active.invalidation:o.price>=active.invalidation;
  const opposite=o.direction!==null&&o.direction!==active.direction&&ranks[o.stage]>=2;
  active.neutralBars=o.stage==="none"?active.neutralBars+1:0;
  if(breached||opposite||active.neutralBars>=3||o.at-active.openedAt>=60*MINUTE){
   emit(breached||opposite?"invalidated":"expired",active);active=null;cooldownUntil=o.at+5*MINUTE;
  }
 }
 if(!active&&o.at>=cooldownUntil&&o.direction&&o.stage!=="none"&&o.invalidation!==null&&Number.isFinite(o.invalidation)&&o.invalidation>0&&(o.direction==="bullish"?o.invalidation<o.price:o.invalidation>o.price)){
  active={id:o.direction+":"+o.at,direction:o.direction,openedAt:o.at,invalidation:o.invalidation,stage:ranks[o.stage]>=3?"developing":o.stage,confirmedBars:0,entered:false,neutralBars:0};
  emit("opened",active);
 }
 if(active){
  const confirming=o.eligible&&o.direction===active.direction&&ranks[o.stage]>=3;
  active.confirmedBars=confirming?(consecutive?active.confirmedBars+1:1):0;
  const candidate=confirming&&active.confirmedBars<2?"developing":o.stage;
  if(o.direction===active.direction&&ranks[candidate]>ranks[active.stage]&&(ranks[candidate]<3||confirming)){
   active.stage=candidate;emit("promoted",active);
  }
  if(!active.entered&&active.confirmedBars>=2){active.entered=true;emit("entry",active);}
 }
 return {state:{lastAt:o.at,cooldownUntil,active},events};
}

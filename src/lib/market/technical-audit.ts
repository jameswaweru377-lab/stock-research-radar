import {advanceEpisode,initialEpisodeState,type EpisodeEvent,type EpisodeObservation,type EpisodeState} from "./technical-episodes";
export type TechnicalAudit={state:EpisodeState;events:EpisodeEvent[]};
export function initialTechnicalAudit():TechnicalAudit{return {state:initialEpisodeState(),events:[]};}
/** Idempotent bounded per-session ledger. Existing events never change. */
export function appendTechnicalObservation(audit:TechnicalAudit,observation:EpisodeObservation):TechnicalAudit{
 const next=advanceEpisode(audit.state,observation);
 if(next.state===audit.state)return audit;
 return {state:next.state,events:[...audit.events,...next.events].slice(-1000)};
}

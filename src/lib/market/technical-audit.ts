import {advanceEpisode,initialEpisodeState,type EpisodeEvent,type EpisodeObservation,type EpisodeState} from "./technical-episodes";
export type TechnicalAuditProvenance={modelVersion:string;symbol:string;sessionDate:string;feed:"iex"|"sip";observedAt:string;barTimestamp:string;spreadBps:number;bullishScore:number;bearishScore:number;gateReasons:string[]};
export type TechnicalAuditEvent=EpisodeEvent&{provenance?:TechnicalAuditProvenance};
export type TechnicalAudit={state:EpisodeState;events:TechnicalAuditEvent[]};
export function initialTechnicalAudit():TechnicalAudit{return {state:initialEpisodeState(),events:[]};}
/** Idempotent bounded per-session ledger. Existing events never change. */
export function appendTechnicalObservation(audit:TechnicalAudit,observation:EpisodeObservation,provenance?:TechnicalAuditProvenance):TechnicalAudit{
 const next=advanceEpisode(audit.state,observation);
 if(next.state===audit.state)return audit;
 return {state:next.state,events:[...audit.events,...next.events.map(event=>({...event,...(provenance?{provenance:{...provenance,gateReasons:[...provenance.gateReasons]}}:{})}))].slice(-1000)};
}

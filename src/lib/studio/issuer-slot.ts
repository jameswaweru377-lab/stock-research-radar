import {marketSessionOpen} from "./market-session";
export const ISSUER_SLOT_LIMIT=25;
export const ISSUER_SLOT_MS=30*60_000;
export const ISSUER_CPU_MAX_MS=30_000;
export function issuerSlotStart(now:Date):string|null{
 return marketSessionOpen(now)?new Date(Math.floor(now.valueOf()/ISSUER_SLOT_MS)*ISSUER_SLOT_MS).toISOString():null;
}
export type IssuerGrant={status:"claimed";slot:string;limit:number;cpuBudgetMs:number}|{status:"paused"|"already-run"|"unavailable"};
export function parseIssuerGrant(value:unknown,slot:string):IssuerGrant{
 if(!value||typeof value!=="object")return {status:"unavailable"};
 const r=value as Record<string,unknown>;
 if(r.status==="paused"||r.status==="already-run")return {status:r.status};
 if(r.status!=="claimed"||typeof r.slot!=="string"||Date.parse(r.slot)!==Date.parse(slot)||typeof r.limit!=="number"||!Number.isInteger(r.limit)||r.limit<1||r.limit>ISSUER_SLOT_LIMIT||typeof r.cpuBudgetMs!=="number"||!Number.isInteger(r.cpuBudgetMs)||r.cpuBudgetMs<1||r.cpuBudgetMs>ISSUER_CPU_MAX_MS)return {status:"unavailable"};
 return {status:"claimed",slot,limit:r.limit,cpuBudgetMs:r.cpuBudgetMs};
}
export function issuerWorkDue(status:"verified"|"incomplete"|"unsupported"|"unavailable",attemptedAt:string,now:Date){
 const days=status==="unavailable"?1:status==="incomplete"?7:90;
 const attempted=Date.parse(attemptedAt);
 return Number.isFinite(attempted)&&now.valueOf()-attempted>=days*86_400_000;
}

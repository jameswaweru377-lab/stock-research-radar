import {expect,it} from "vitest";
import {appendTechnicalObservation,initialTechnicalAudit} from "./technical-audit";
it("retains the original entry after subsequent observations and duplicates",()=>{
 const observation={at:60000,direction:"bullish" as const,stage:"confirmed" as const,price:100,invalidation:98,eligible:true};
 const opened=appendTechnicalObservation(initialTechnicalAudit(),observation);
 const entered=appendTechnicalObservation(opened,{...observation,at:120000});
 const later=appendTechnicalObservation(entered,{...observation,at:180000,price:97});
 expect(later.events.slice(0,entered.events.length)).toEqual(entered.events);
 expect(appendTechnicalObservation(later,{...observation,at:180000})).toBe(later);
 expect(later.events.filter(e=>e.kind==="entry")).toHaveLength(1);
});

it("preserves a copy of event provenance rather than mutating prior evidence",()=>{
 const observation={at:60000,direction:"bullish" as const,stage:"confirmed" as const,price:100,invalidation:98,eligible:true};
 const provenance={modelVersion:"v2",symbol:"AAPL",sessionDate:"2026-11-09",feed:"iex" as const,observedAt:new Date(60000).toISOString(),barTimestamp:new Date(0).toISOString(),spreadBps:20,bullishScore:80,bearishScore:25,gateReasons:[] as string[]};
 const audit=appendTechnicalObservation(initialTechnicalAudit(),observation,provenance);
 provenance.gateReasons.push("later");expect(audit.events[0].provenance?.gateReasons).toEqual([]);
 expect(audit.events[0].provenance?.symbol).toBe("AAPL");
});

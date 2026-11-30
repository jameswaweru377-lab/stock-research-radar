import {describe,expect,it} from "vitest";
import {defaultWorkflow,parseWorkflowPolicy,workflowCommand,parseWorkflowCommand,dueWorkflowJobs} from "./research-workflow";

describe("shared research workflow policy",()=>{
 it("preserves daily jobs and picks only the job due at its UTC time",()=>{
  const p=defaultWorkflow();
  expect(dueWorkflowJobs(p,new Date("2026-11-30T13:00:00Z"))).toEqual(["luna"]);
  expect(dueWorkflowJobs(p,new Date("2026-11-30T13:15:00Z"))).toEqual([]);
 });
 it("supports configurable times and job-specific bounded options without changing the backend",()=>{
  const p=defaultWorkflow();p.jobs.issuer.at="07:30";p.issuerBatch=50;p.lunaTop=8;p.lunaFocus="evidence-only";
  expect(parseWorkflowPolicy(p)).toEqual(p);
  expect(dueWorkflowJobs(p,new Date("2026-11-30T07:30:00Z"))).toEqual([]);
  expect(workflowCommand(p,"issuer")).toEqual({version:1,job:"issuer",issuerBatch:25,issuerSlot:true});
  expect(workflowCommand(p,"luna")).toEqual({version:1,job:"luna",lunaTop:8,lunaFocus:"evidence-only"});
 });
 it("never allows greater provider or AI caps, invalid schedule or arbitrary command fields",()=>{
  for(const change of [{issuerBatch:101},{lunaTop:16},{lunaFocus:"all-news"},{jobs:{...defaultWorkflow().jobs,luna:{enabled:true,at:"14:00"}}}])expect(parseWorkflowPolicy({...defaultWorkflow(),...change})).toBeNull();
  expect(parseWorkflowCommand({version:1,job:"issuer",issuerBatch:101})).toBeNull();
  expect(parseWorkflowCommand({version:1,job:"luna",lunaTop:15,lunaFocus:"news-first",maxRequests:100})).toBeNull();
  expect(parseWorkflowCommand({version:1,job:"custom-url",url:"https://example.com"})).toBeNull();
 });
 it("does not dispatch disabled jobs",()=>{
  const p=defaultWorkflow();p.jobs.luna.enabled=false;
  expect(dueWorkflowJobs(p,new Date("2026-11-30T13:00:00Z"))).toEqual([]);
 });
});

it("schedules only half-hour issuer slots during the regular US market session",()=>{
 const p=defaultWorkflow();
 expect(dueWorkflowJobs(p,new Date("2026-11-30T08:00:00Z"))).not.toContain("issuer");
 expect(dueWorkflowJobs(p,new Date("2026-11-30T14:30:00Z"))).toEqual(["issuer"]);
 expect(dueWorkflowJobs(p,new Date("2026-11-30T15:00:00Z"))).toEqual(["issuer"]);
 expect(dueWorkflowJobs(p,new Date("2026-11-30T15:15:00Z"))).not.toContain("issuer");
 expect(dueWorkflowJobs(p,new Date("2026-11-30T21:00:00Z"))).not.toContain("issuer");
 expect(dueWorkflowJobs(p,new Date("2026-11-27T18:00:00Z"))).not.toContain("issuer");
 expect(dueWorkflowJobs(p,new Date("2026-11-29T15:00:00Z"))).not.toContain("issuer");
 expect(dueWorkflowJobs(p,new Date("2027-06-01T13:30:00Z"))).toEqual(["issuer"]);
});
it("caps old configured policy at twenty-five issuers without disabling other jobs",()=>{
 const p=defaultWorkflow();p.issuerBatch=100;
 expect(workflowCommand(p,"issuer")).toEqual({version:1,job:"issuer",issuerBatch:25,issuerSlot:true});
});

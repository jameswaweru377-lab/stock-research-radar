import {describe,expect,it,vi} from "vitest";
import {handleWorkflowRequest,runNativeWorkflow} from "./research-workflow.server";
import {defaultWorkflow} from "./research-workflow";
const token="a".repeat(64);
const cfg={url:"https://fixture.supabase.co",publishableKey:"fixture",token};
const uri="https://stock-research-radar.vercel.app/api/studio/workflow";
const req=(body:unknown,credential=token)=>new Request(uri,{method:"POST",headers:{Authorization:"Bearer "+credential,"Content-Type":"application/json"},body:JSON.stringify(body)});
const setup=()=>{
 const claim=vi.fn(async()=> "claimed" as const),check=vi.fn(async()=>true),run=vi.fn(async()=>Response.json({status:"completed"}));
 return {config:()=>cfg,claim,check,run,readPolicy:vi.fn(async()=>defaultWorkflow())};
};
describe("authenticated reusable processing engine",()=>{
 it("checks readiness without obtaining a job claim or invoking research",async()=>{
  const d=setup();
  expect(await (await handleWorkflowRequest(new Request(uri,{headers:{Authorization:"Bearer "+token}}),d)).json()).toEqual({status:"ready",version:1,issuerSlots:true,momentumSlots:true});
  expect(d.check).toHaveBeenCalledTimes(1);expect(d.claim).not.toHaveBeenCalled();expect(d.run).not.toHaveBeenCalled();
 });
 it("rejects invalid commands or credentials without processing",async()=>{
  const d=setup();
  expect((await handleWorkflowRequest(req({version:1,job:"issuer",issuerBatch:101}),d)).status).toBe(400);
  expect((await handleWorkflowRequest(req({version:1,job:"issuer",issuerBatch:10},"wrong"),d)).status).toBe(401);
  expect(d.claim).not.toHaveBeenCalled();expect(d.run).not.toHaveBeenCalled();
 });
 it("does not invoke work if the database says the job was already claimed or unavailable",async()=>{
  for(const status of ["already-run","unavailable","unauthorized"] as const){
   const d={...setup(),claim:vi.fn(async()=>status)};
   const response=await handleWorkflowRequest(req({version:1,job:"issuer",issuerBatch:10}),d);
   expect(response.status).toBe(status==="already-run"?200:status==="unauthorized"?401:503);
   expect(d.run).not.toHaveBeenCalled();
  }
 });
 it("uses exactly the authenticated bounded command",async()=>{
  const d=setup(),command={version:1,job:"issuer",issuerBatch:23};
  expect((await handleWorkflowRequest(req(command),d)).status).toBe(200);
  expect(d.claim).toHaveBeenCalledWith("issuer",cfg,token);
  expect(d.run).toHaveBeenCalledWith(command);
 });
 it("honors Cloudflare policy in native fallback and shares the same claim",async()=>{
  const policy=defaultWorkflow();policy.issuerBatch=25;
  const d={...setup(),readPolicy:vi.fn(async()=>policy)};
  await runNativeWorkflow("issuer",d);
  expect(d.check).toHaveBeenCalledWith(cfg,cfg.token);
  expect(d.claim).not.toHaveBeenCalled();
  expect(d.run).toHaveBeenCalledWith({version:1,job:"issuer",issuerBatch:25,issuerSlot:true});
  policy.jobs.issuer.enabled=false;d.run.mockClear();d.claim.mockClear();
  expect(await (await runNativeWorkflow("issuer",d)).json()).toMatchObject({status:"skipped"});
  expect(d.run).not.toHaveBeenCalled();expect(d.claim).not.toHaveBeenCalled();
 });
 it("falls back to existing default work when coordination storage is not configured",async()=>{
   const d={...setup(),config:()=>null};
   await runNativeWorkflow("discovery",d);
   expect(d.run).toHaveBeenCalledWith({version:1,job:"discovery"});expect(d.claim).not.toHaveBeenCalled();
 });
});

it("authenticates slot commands but leaves their durable slot claim to the issuer job",async()=>{
 const d=setup(),command={version:1,job:"issuer",issuerBatch:20,issuerSlot:true};
 expect((await handleWorkflowRequest(req(command),d)).status).toBe(200);
 expect(d.check).toHaveBeenCalledWith(cfg,token);
 expect(d.claim).not.toHaveBeenCalled();
 expect(d.run).toHaveBeenCalledWith(command);
 const blocked={...setup(),check:vi.fn(async()=>false)};
 expect((await handleWorkflowRequest(req(command),blocked)).status).toBe(401);
 expect(blocked.run).not.toHaveBeenCalled();
});

it("authenticates the bounded momentum command without consuming a daily job claim",async()=>{
 const runMomentum=vi.fn(async()=>Response.json({status:"completed"})),d={...setup(),runMomentum};
 expect((await handleWorkflowRequest(req({version:1,job:"momentum"}),d)).status).toBe(200);
 expect(runMomentum).toHaveBeenCalledTimes(1);expect(d.check).toHaveBeenCalledWith(cfg,token);expect(d.claim).not.toHaveBeenCalled();
 expect((await handleWorkflowRequest(req({version:1,job:"momentum",extra:1}),d)).status).toBe(400);
 expect((await handleWorkflowRequest(req({version:1,job:"momentum"}),{...d,check:async()=>false})).status).toBe(401);
 expect(runMomentum).toHaveBeenCalledTimes(1);
});

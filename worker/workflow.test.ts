import {describe,expect,it,vi} from "vitest";
import {dispatchScheduled,workflowStatus} from "./workflow";
import {defaultWorkflow} from "../src/lib/studio/research-workflow";
const token="a".repeat(64);
const env={RADAR_WORKFLOW_ENABLED:"true",RADAR_STUDIO_REPORT_TOKEN:token};
const time=Date.parse("2026-11-30T07:00:00Z");
describe("Cloudflare research coordinator",()=>{
 it("makes no backend requests outside a schedule or while not configured",async()=>{
  const call=vi.fn();
  await dispatchScheduled(time+900000,env,call);
  await dispatchScheduled(time,{},call);
  expect(call).not.toHaveBeenCalled();
 });
 it("dispatches one fixed-origin bounded job only after authenticated backend readiness",async()=>{
  const call=vi.fn().mockResolvedValueOnce(new Response('{"status":"ready","version":1}')).mockResolvedValueOnce(new Response('{"status":"completed"}'));
  await dispatchScheduled(time,env,call);
  expect(call).toHaveBeenCalledTimes(2);
  for(const [url,init] of call.mock.calls){
   expect(url).toBe("https://stock-research-radar.vercel.app/api/studio/workflow");
   expect(init.redirect).toBe("manual");
   expect(new Headers(init.headers).get("Authorization")).toBe("Bearer "+token);
  }
  expect(JSON.parse(call.mock.calls[1][1].body)).toEqual({version:1,job:"report"});
 });
 it("does not dispatch work to an old/unready backend or follow redirects",async()=>{
  const call=vi.fn().mockResolvedValue(new Response(null,{status:401}));
  await dispatchScheduled(time,env,call);
  expect(call).toHaveBeenCalledTimes(1);
 });
 it("never reveals credentials in public status",()=>{
  const result=workflowStatus(env);
  expect(result.configured).toBe(true);
  expect(JSON.stringify(result)).not.toContain(token);
 });
});
it("dispatches only a slot-capable backend during market hours and caps the batch",async()=>{
 const call=vi.fn().mockResolvedValueOnce(new Response('{"status":"ready","version":1,"issuerSlots":true}')).mockResolvedValueOnce(new Response('{"status":"completed"}'));
 await dispatchScheduled(Date.parse("2026-11-30T15:30:00Z"),env,call);
 expect(call).toHaveBeenCalledTimes(2);
 expect(JSON.parse(call.mock.calls[1][1].body)).toEqual({version:1,job:"issuer",issuerBatch:25,issuerSlot:true});
});
it("never dispatches an issuer slot against an older backend",async()=>{
 const call=vi.fn().mockResolvedValueOnce(new Response('{"status":"ready","version":1}'));
 await dispatchScheduled(Date.parse("2026-11-30T15:30:00Z"),env,call);
 expect(call).toHaveBeenCalledTimes(1);
});

it("uses the approved 25-issuer cap even when the stored policy still says 20",()=>{
 const policy=defaultWorkflow();policy.issuerBatch=20;
 const result=workflowStatus({...env,RADAR_WORKFLOW_POLICY:JSON.stringify(policy)});
 expect(result.configured).toBe(true);
 expect(result.policy?.issuerBatch).toBe(25);
});


it("dispatches the independent bounded IEX scan at each eligible quarter hour",async()=>{
 const call=vi.fn().mockResolvedValueOnce(new Response('{"status":"ready","version":1,"momentumSlots":true}')).mockResolvedValueOnce(new Response('{"status":"completed"}'));
 await dispatchScheduled(Date.parse("2026-12-03T15:15:00Z"),env,call);
 expect(call).toHaveBeenCalledTimes(2);
 expect(JSON.parse(call.mock.calls[1][1].body)).toEqual({version:1,job:"momentum"});
});
it("dispatches momentum first and isolates its failure from the issuer scan",async()=>{
 const call=vi.fn().mockResolvedValueOnce(new Response('{"status":"ready","version":1,"issuerSlots":true,"momentumSlots":true}')).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(new Response('{"status":"completed"}'));
 await dispatchScheduled(Date.parse("2026-12-03T15:30:00Z"),env,call);
 expect(call).toHaveBeenCalledTimes(3);
 expect(JSON.parse(call.mock.calls[1][1].body)).toEqual({version:1,job:"momentum"});
 expect(JSON.parse(call.mock.calls[2][1].body)).toEqual({version:1,job:"issuer",issuerBatch:25,issuerSlot:true});
});

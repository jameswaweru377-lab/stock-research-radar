import {describe,expect,it,vi} from "vitest";
import {inspectPushBrowser} from "./browser-push-readiness";
const origin="https://radar.example";
const context={secure:true,origin,pushSupported:true,permission:"default" as const};
function browser(scriptURL=origin+"/sw.js",scope=origin+"/",subscription:PushSubscription|null=null){
 const getSubscription=vi.fn(async()=>subscription),subscribe=vi.fn(async()=>{throw Error("Unexpected subscription")});
 const registration={scope,active:{scriptURL,state:"activated"},pushManager:{getSubscription,subscribe}} as unknown as ServiceWorkerRegistration;
 const getRegistration=vi.fn(async()=>registration);return {registration,getRegistration,getSubscription,subscribe};
}
describe("browser push readiness is inspection only",()=>{
 it("reports insecure or missing browser capability without inspecting a worker",async()=>{
  const b=browser();
  expect((await inspectPushBrowser({...context,secure:false,getRegistration:b.getRegistration})).browser).toBe("unsupported");
  expect((await inspectPushBrowser({...context,pushSupported:false,getRegistration:b.getRegistration})).browser).toBe("unsupported");
  expect(b.getRegistration).not.toHaveBeenCalled();
 });
 it("reports permission separately and reads the registered app worker without creating consent",async()=>{
  const b=browser();const result=await inspectPushBrowser({...context,getRegistration:b.getRegistration});
  expect(result).toEqual({browser:"ready",permission:"default",registration:b.registration,subscription:null});
  expect(b.getSubscription).toHaveBeenCalledOnce();expect(b.subscribe).not.toHaveBeenCalled();
 });
 it("refuses an unrelated active worker",async()=>{
  const b=browser(origin+"/other.js");const result=await inspectPushBrowser({...context,getRegistration:b.getRegistration});
  expect(result.browser).toBe("worker");expect(result.registration).toBeNull();expect(b.getSubscription).not.toHaveBeenCalled();
 });
 it("never retains a prior worker or device subscription when inspection fails",async()=>{
  const sub={endpoint:"https://example.invalid/device"} as PushSubscription;
  const b=browser(undefined,undefined,sub);
  expect((await inspectPushBrowser({...context,getRegistration:b.getRegistration})).subscription).toBe(sub);
  expect(await inspectPushBrowser({...context,getRegistration:async()=>{throw Error("private data")}})).toEqual({browser:"worker",permission:"default",registration:null,subscription:null});
 });
 it("finishes without a subscription if inspection times out",async()=>{
  const controller=new AbortController();
  const inspection=inspectPushBrowser({...context,getRegistration:()=>new Promise(()=>{})},controller.signal);
  controller.abort();
  expect(await inspection).toEqual({browser:"worker",permission:"default",registration:null,subscription:null});
 });
 it("detects blocked permission without requesting permission or subscribing",async()=>{
  const b=browser();const result=await inspectPushBrowser({...context,permission:"denied",getRegistration:b.getRegistration});
  expect(result.browser).toBe("denied");expect(result.permission).toBe("denied");expect(b.subscribe).not.toHaveBeenCalled();
 });
});

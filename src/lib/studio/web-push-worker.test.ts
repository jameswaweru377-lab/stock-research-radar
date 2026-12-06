import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
function worker(active=true){
 const handlers=new Map<string,(event:Record<string,unknown>)=>void>();
 const showNotification=vi.fn(async()=>undefined);const getSubscription=vi.fn(async()=>active?{}:null);
 const openWindow=vi.fn(async()=>undefined);const focus=vi.fn(async()=>undefined);
 runInNewContext(readFileSync(new URL("../../../public/sw.js",import.meta.url),"utf8"),{self:{location:{origin:"https://radar.example"},addEventListener:(type:string,listener:(e:Record<string,unknown>)=>void)=>handlers.set(type,listener),registration:{showNotification,pushManager:{getSubscription}},clients:{matchAll:vi.fn(async()=>[]),openWindow,focus}},URL,Response});
 async function emit(type:string,event:Record<string,unknown>){const pending:Promise<unknown>[]=[];handlers.get(type)?.({...event,waitUntil:(p:Promise<unknown>)=>pending.push(p)});await Promise.all(pending);}
 return {showNotification,openWindow,emit};
}
describe("consent-gated Web Push worker",()=>{
 it("rejects arbitrary payload and renders generic digest only for empty data",async()=>{
   const w=worker();await w.emit("push",{data:{text:()=>"buy NOW",json:()=>({body:"private",url:"https://evil.test"})}});
   expect(w.showNotification).not.toHaveBeenCalled();await w.emit("push",{});
   expect(w.showNotification).toHaveBeenCalledWith("Daily research report available",expect.objectContaining({body:"Open Stock Research Radar to review the latest archived US market session.",tag:"radar-daily-digest"}));
   expect(JSON.stringify(w.showNotification.mock.calls)).not.toContain("evil.test");
 });
 it("does not show a queued push if the browser subscription no longer exists",async()=>{
   const w=worker(false);await w.emit("push",{});expect(w.showNotification).not.toHaveBeenCalled();
 });
 it("uses a fixed reports route and never navigates to an untrusted payload URL",async()=>{
   const w=worker();const close=vi.fn();await w.emit("notificationclick",{notification:{close,data:{url:"https://evil.test"}}});expect(close).toHaveBeenCalled();expect(w.openWindow).toHaveBeenCalledWith("https://radar.example/reports");
 });
});

it("shows encrypted alert content and opens only its allowed same-origin stock path",async()=>{
 const w=worker();await w.emit("push",{data:{json:()=>({title:"NVDA +3%",body:"Synthetic fixture",url:"/stocks/NVDA"})}});
 expect(w.showNotification).toHaveBeenCalledWith("NVDA +3%",expect.objectContaining({body:"Synthetic fixture",data:{url:"/stocks/NVDA"}}));
 await w.emit("notificationclick",{notification:{close:vi.fn(),data:{url:"/stocks/NVDA"}}});
 expect(w.openWindow).toHaveBeenCalledWith("https://radar.example/stocks/NVDA");
});

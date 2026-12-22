import {describe,expect,it} from "vitest";
import {runStep,readState} from "./forward-test-server";
import {FORWARD_SYMBOLS,type FBar} from "./forward-test";
import type {ArchiveBucket} from "../studio/score-archive-r2";
function bucket(){
 const files=new Map<string,string>();
 const b={head:async(k:string)=>files.has(k)?{}:null,get:async(k:string)=>files.has(k)?{etag:files.get(k),text:async()=>files.get(k)!}:null,put:async(k:string,v:string)=>{files.set(k,v);return {};},list:async()=>({objects:[],truncated:false})} as unknown as ArchiveBucket;
 return {b,files};
}
function bars(n:number):FBar[]{const out:FBar[]=[];const d=new Date("2025-01-01T00:00:00Z");let p=100;while(out.length<n){if(d.getUTCDay()%6){out.push([d.toISOString().slice(0,10),p,p*1.01,p*0.99,p*1.001]);p*=1.001;}d.setUTCDate(d.getUTCDate()+1);}return out;}
const all=Object.fromEntries(FORWARD_SYMBOLS.map(s=>[s,bars(240)]));
describe("forward test daily step",()=>{
 it("launches once, then adds new days once, with one write-once file per day",async()=>{
  const {b,files}=bucket();
  const day=(i:number)=>new Date(Date.parse(all.SPY[i][0])+86_400_000*2).toISOString();
  const first=await runStep(b,async()=>Object.fromEntries(FORWARD_SYMBOLS.map(s=>[s,all[s].slice(0,215)])),new Date(day(214)));
  expect(first.status).toBe("launched");
  expect((await readState(b))!.bars.SPY).toHaveLength(200);
  const fetchAll=async()=>all;
  const second=await runStep(b,fetchAll,new Date(day(218)));
  expect(second.status).toBe("updated");
  const dayFiles=[...files.keys()].filter(k=>k.includes("/days/"));
  expect(dayFiles.length).toBeGreaterThan(0);
  const snapshot=JSON.stringify([...files.entries()]);
  expect((await runStep(b,fetchAll,new Date(day(218)))).status).toBe("unchanged");
  expect(JSON.stringify([...files.entries()])).toBe(snapshot);
 });
 it("does not start when a stock lacks 200 clean days",async()=>{
  const {b}=bucket();
  await expect(runStep(b,async()=>({...all,AAPL:all.AAPL.slice(0,50)}),new Date("2026-12-19T07:00:00Z"))).rejects.toThrow();
 });
});

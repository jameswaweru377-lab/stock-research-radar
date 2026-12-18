import {describe,expect,it} from "vitest";
import {runStep,readState} from "./forward-test-server";
import {FORWARD_SYMBOLS,EXTRA_SYMBOLS,buildReport,type FBar} from "./forward-test";
import type {ArchiveBucket} from "../studio/score-archive-r2";
function bucket(){
 const files=new Map<string,string>();
 const b={head:async(k:string)=>files.has(k)?{}:null,get:async(k:string)=>files.has(k)?{text:async()=>files.get(k)!}:null,put:async(k:string,v:string)=>{files.set(k,v);return {};},list:async()=>({objects:[],truncated:false})} as unknown as ArchiveBucket;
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
 it("adds the extra stocks once, keeps them out of the totals, and lists them as their own group",async()=>{
  const {b}=bucket();
  const day=(i:number)=>new Date(Date.parse(all.SPY[i][0])+86_400_000*2).toISOString();
  const withExtras=Object.fromEntries([...FORWARD_SYMBOLS,...EXTRA_SYMBOLS].map(s=>[s,all.SPY]));
  await runStep(b,async()=>Object.fromEntries(FORWARD_SYMBOLS.map(s=>[s,all[s].slice(0,215)])),new Date(day(214)));
  const step=await runStep(b,async()=>withExtras,new Date(day(214)));
  expect(step).toMatchObject({addedExtras:EXTRA_SYMBOLS,skippedExtras:[]});
  const state=(await readState(b))!;
  expect(EXTRA_SYMBOLS.every(s=>state.bars[s].length===state.bars.SPY.length)).toBe(true);
  const report=buildReport(state);
  expect(report.stocks).toBe(25);
  expect(report.totals.hold.start).toBe(250_000);
  expect(report.groups.at(-1)!.rows.map(r=>r.symbol)).toEqual(EXTRA_SYMBOLS);
  const without=structuredClone(state);for(const x of EXTRA_SYMBOLS)delete without.bars[x];
  expect(report.totals.hold.value).toBe(buildReport(without).totals.hold.value);
  // joined once: a second run changes nothing
  expect((await runStep(b,async()=>withExtras,new Date(day(214)))).status).toBe("unchanged");
  // an extra without 200 clean days is skipped, not half-added
  const short=bucket();
  await runStep(short.b,async()=>Object.fromEntries(FORWARD_SYMBOLS.map(s=>[s,all[s].slice(0,215)])),new Date(day(214)));
  const skipped=await runStep(short.b,async()=>({...withExtras,ISSC:all.SPY.slice(100,215)}),new Date(day(214)));
  expect(skipped).toMatchObject({addedExtras:["RXT"],skippedExtras:["ISSC"]});
 });
});

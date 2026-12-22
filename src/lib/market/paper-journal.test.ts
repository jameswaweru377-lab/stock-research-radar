import {expect,it} from "vitest";
import {FORWARD_SYMBOLS,type FBar} from "./forward-test";
import {runStep,readState,openingObservation} from "./forward-test-server";
import {researchSessions} from "./research-calendar";
import type {ArchiveBucket} from "../studio/score-archive-r2";
const sessions=researchSessions("2026-01-01","2026-12-18");
const now=new Date("2026-12-19T08:00Z");
const bar=(d:string):FBar=>[d,100,102,99,100];
const rows=(days:string[])=>Object.fromEntries(FORWARD_SYMBOLS.map(s=>[s,days.map(bar)]));
const start=sessions.slice(-3)[0],late=sessions.at(-2)!;
function makeBucket(){
 const files=new Map<string,string>();let interrupt=false;
 const b={get:async(key:string)=>{const value=files.get(key);return value?{etag:value,text:async()=>value}:null;},
 head:async(key:string)=>files.has(key)?{}:null,
 put:async(key:string,value:string,opt:{onlyIf?:{etagMatches?:string;etagDoesNotMatch?:string}})=>{
  const cond=opt?.onlyIf;
  if(cond?.etagDoesNotMatch&&files.has(key)||cond?.etagMatches&&cond.etagMatches!==files.get(key))return null;
  if(interrupt&&cond?.etagMatches){interrupt=false;throw Error("interruption");}
  files.set(key,value);return {};
 }} as unknown as ArchiveBucket;
 return {files,b,stop:()=>{interrupt=true;}};
}
async function launch(){
 const store=makeBucket();
 await runStep(store.b,async()=>rows(sessions.slice(0,-2)),new Date(late+"T07:00Z"));return store;
}
it("replays a late missing date and handles 24 to 25, retries and interruption",async()=>{
 const {files,b,stop}=await launch();
 const raw=rows(sessions.slice(-3)),partial={...raw,QQQ:[bar(start),bar(sessions.at(-1)!)]};
 await runStep(b,async()=>partial,now);
 expect((await readState(b))?.bars.QQQ.some(row=>row[0]===late)).toBe(false);
 stop();await expect(runStep(b,async()=>raw,now)).rejects.toThrow("interruption");
 await runStep(b,async()=>raw,now);
 expect((await readState(b))?.bars.QQQ.filter(row=>row[0]===late)).toHaveLength(1);
 const frozen=[...files];expect((await runStep(b,async()=>raw,now)).status).toEqual("unchanged");
 expect([...files]).toEqual(frozen);
});
it("serializes competing writers and quarantines contradictory corrections",async()=>{
 const {b}=await launch(),raw=rows([start,late]);
 await Promise.all(["QQQ","SPY"].map(s=>runStep(b,async()=>({...raw,[s]:[bar(start)]}),now)));
 const state=(await readState(b))!;
 expect(FORWARD_SYMBOLS.filter(s=>state.bars[s].at(-1)![0]===late)).toHaveLength(25);
 raw.SPY[1][4]=101;await runStep(b,async()=>raw,now);
 expect((await readState(b))!.paused.SPY).toBeTruthy();
});
it("requires a completed opening minute for each symbol",()=>{
 const first={t:"2026-12-18T14:30:00Z",o:100,h:103,l:98,c:101,v:10};
 const at=new Date("2026-12-18T14:46:00Z");
 expect(openingObservation([first],at)?.bar[1]).toBe(100);
 expect(openingObservation([{...first,t:"2026-12-18T14:31:00Z"}],at)).toBeNull();
 expect(openingObservation([first],new Date(+at-1))).toBeNull();
 expect(openingObservation([first,{...first,c:99}],at)).toBeNull();
});
import {buildReport} from "./forward-test";
import {signalCells} from "./forward-signals";
it("withholds incomplete totals and counts only fully covered days",async()=>{
 const {b}=await launch(),raw=rows(sessions.slice(-3));
 await runStep(b,async()=>({...raw,QQQ:[bar(start),bar(sessions.at(-1)!)]}),now);
 const r=buildReport((await readState(b))!);
 expect(r.days).toBe(0);expect(r.totals.hold.value).toBeNull();
 await runStep(b,async()=>raw,now);
 const full=buildReport((await readState(b))!);
 expect(full.coverage.map(d=>d.observed)).toEqual([25,25]);
 expect(full.days).toBe(0);expect(full.totals.hold.value).toBeNull();
 const timely=await launch();
 const evidence=async(day:string)=>FORWARD_SYMBOLS.map(symbol=>({symbol,at:day+"T14:30:00Z",open:100,volume:10,feed:"iex" as const,basis:"split" as const}));
 await runStep(timely.b,async()=>raw,new Date(sessions.at(-1)!+"T06:30Z"),evidence);
 await runStep(timely.b,async()=>raw,now,evidence);
 const report=buildReport((await readState(timely.b))!);
 expect(report.days).toBe(2);expect(report.totals.hold.value).toBeCloseTo(249625);
});
it.each([4/3,2])("normalizes restated OHLCV by %s",async(factor)=>{
 const {b}=await launch(),raw=rows(sessions.slice(-3));
 raw.SPY=raw.SPY.map(([d,o,h,l,c])=>[d,o/factor,h/factor,l/factor,c/factor,300*factor]);
 await runStep(b,async()=>raw,now);
 expect((await readState(b))!.bars.SPY.at(-1)!.slice(1)).toEqual([100,102,99,100,300]);
});
it("uses actual volume for confluence and refuses missing volume",()=>{
 const hist:FBar[]=sessions.slice(-200).map(d=>[d,100,100,100,100,100]);
 hist[199]=[sessions.at(-1)!,100,102,100,102,200];
 const cell=()=>signalCells(hist,hist[199][0],false)["Combined confluence"];
 expect(cell().waiting).toBe("long");
 hist[199].pop();expect(cell().waiting).toBeNull();
});
it("requires an independently timed opening print and a prior receipt before projecting paper fills",async()=>{
 const {b}=makeBucket();
 const raw=rows(sessions.slice(-3));
 const stamp=late+"T14:30:00Z";
 const open=(symbol:string)=>({symbol,at:stamp,open:100,volume:10,feed:"iex" as const,basis:"split" as const});
 const data=async()=>[open("SPY"),{...open("QQQ"),at:late+"T14:31:00Z"},{...open("CAT"),open:99}];
 await runStep(b,async()=>rows(sessions.slice(0,-2)),new Date(late+"T07:00Z"),data);
 const at=new Date(sessions.at(-1)!+"T06:30Z");
 await runStep(b,async()=>raw,at,data);
 const r=buildReport((await readState(b))!);
 expect(r.coverage[0]).toMatchObject({observed:25,openings:1});
 expect(r.tested).toBe(1);expect(r.totals.hold.value).toBeNull();
 const all=async()=>FORWARD_SYMBOLS.map(open);
 await runStep(b,async()=>raw,at,all);
 expect(buildReport((await readState(b))!).totals.hold.value).toBeCloseTo(249625);
 expect((await runStep(b,async()=>raw,at,all)).status).toBe("unchanged");
});
it("does not count fills when the preceding mark first arrives after the intended open",async()=>{
 const {b}=makeBucket();
 const all=async(day:string)=>FORWARD_SYMBOLS.map(symbol=>({symbol,at:day+"T14:30:00Z",open:100,volume:10,feed:"iex" as const,basis:"split" as const}));
 await runStep(b,async()=>rows(sessions.slice(0,-2)),new Date(late+"T07:00Z"),all);
 await runStep(b,async()=>rows(sessions.slice(-3)),now,all);
 const r=buildReport((await readState(b))!);
 expect(r.tested).toBe(0);expect(r.totals.hold.value).toBeNull();
});

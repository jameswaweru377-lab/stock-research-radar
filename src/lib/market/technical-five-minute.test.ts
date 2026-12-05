import {expect,it} from "vitest";
import {assessFiveMinute,simulateFiveMinute,replayFiveMinute,FIVE_MINUTE_MS} from "./technical-five-minute";
import type {ChartBar} from "./chart-intervals";
const bars=(n:number):ChartBar[]=>Array.from({length:n},(_,i)=>{const close=80+i*.3;return {timestamp:new Date(i*FIVE_MINUTE_MS).toISOString(),open:close-.2,high:close+.02,low:close-.25,close,volume:i===15?40000:15000};});
it("uses native complete five-minute windows and recovers after older gaps",()=>{
 const b=bars(35).filter((_,i)=>i!==2);
 expect(assessFiveMinute(b.slice(0,16),"momentum-baseline",20)).toBeNull();
 expect(assessFiveMinute(b,"momentum-baseline",20)).not.toBeNull();
});
it("blocks missing liquidity, invalid timestamps and excessive spread",()=>{
 const b=bars(16);
 expect(assessFiveMinute(b.map(x=>({...x,volume:1})),"structure-breakout",20)).toBeNull();
 expect(assessFiveMinute(b,"structure-breakout",100)).toBeNull();
 expect(assessFiveMinute(b.map(x=>({...x,timestamp:"invalid"})),"structure-breakout",20)).toBeNull();
});
it("simulates next bucket with adverse costs and rejects gapped horizons",()=>{
 const b=bars(20),s=assessFiveMinute(b.slice(0,16),"momentum-baseline",20)!;
 expect(s).not.toBeNull();expect(simulateFiveMinute(b,15,s,3,12)).not.toBeNull();
 expect(simulateFiveMinute(b.filter((_,i)=>i!==17),15,s,3,12)).toBeNull();
});
it("deduplicates overlapping planned horizons",()=>{
 const entries=replayFiveMinute(bars(78),"momentum-baseline",3,12);
 expect(entries.length).toBeGreaterThan(1);
 expect(entries.every((e,i)=>!i||Date.parse(e.at)-Date.parse(entries[i-1].at)>=4*FIVE_MINUTE_MS)).toBe(true);
});
it("does not infer an opening range from a late first print",()=>{
 const b=bars(20).map((x,i)=>({...x,timestamp:new Date(Date.UTC(2026,9,5,13,35)+i*FIVE_MINUTE_MS).toISOString()}));
 expect(assessFiveMinute(b,"opening-range-breakout",20)).toBeNull();
});
it("requires exact contemporaneous benchmark history for relative strength",()=>{
 const b=bars(16);expect(assessFiveMinute(b,"relative-strength-breakout",20,[])).toBeNull();
 expect(assessFiveMinute(b,"relative-strength-breakout",20,b.slice(0,-1))).toBeNull();
});

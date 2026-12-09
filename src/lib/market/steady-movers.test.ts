import {expect,it} from "vitest";
import {dailyContext,scoreSteadiness,signedTrendFit} from "./steady-movers";
const bar=(i:number,c:number,v=10000)=>({timestamp:new Date(Date.UTC(2026,11,9,14,30+5*i)).toISOString(),open:c,high:c*1.002,low:c*0.998,close:c,volume:v,vwap:c});
const input=(price:number,prev:number)=>({symbol:"X",name:"X",price,changePercent:100*(price/prev-1),change:price-prev});

it("rates a smooth climb that holds near the high as Steady",()=>{
 const bars=Array.from({length:30},(_,i)=>bar(i,10+i*0.1));
 const s=scoreSteadiness(input(12.9,10),bars,500000,0.4)!;
 expect(s.label).toBe("Steady");expect(s.steadyScore).toBeGreaterThan(80);expect(s.direction).toBe("up");
 expect(s.volumePace).toBeCloseTo(300000/(500000*0.4));
});
it("marks a spike that gave most of it back as Faded",()=>{
 const path=[10,10,18,17,15,13,12,11.5,11.2,11];
 const s=scoreSteadiness(input(11,10),path.map((c,i)=>bar(i,c)),null,0.2)!;
 expect(s.label).toBe("Faded");expect(s.giveback).toBeGreaterThan(0.8);
});
it("marks a single-jump move as not Steady even if it held",()=>{
 const path=[10,10,10,10,10,14,14,14,14,14];
 const s=scoreSteadiness(input(14,10),path.map((c,i)=>bar(i,c)),null,0.2)!;
 expect(s.biggestBarShare).toBeCloseTo(1);expect(s.label).not.toBe("Steady");
});
it("scores decliners in the falling direction",()=>{
 const bars=Array.from({length:20},(_,i)=>bar(i,20-i*0.3));
 const s=scoreSteadiness(input(14.3,20),bars,null,0.3)!;
 expect(s.direction).toBe("down");expect(s.label).toBe("Steady");
});
it("needs at least 30 minutes of bars",()=>{expect(scoreSteadiness(input(11,10),[bar(0,10)],null,0.1)).toBeNull();});
it("trend fit is signed",()=>{expect(signedTrendFit([1,2,3,4])).toBeCloseTo(1,1);expect(signedTrendFit([4,3,2,1])).toBeLessThan(-0.9);});
it("daily context counts faded past spikes and recent change",()=>{
 const d=(day:number,c:number)=>({timestamp:`2026-11-${String(day).padStart(2,"0")}T00:00:00Z`,open:c,high:c,low:c,close:c,volume:100});
 const daily=[d(1,10),d(2,13),d(3,11),d(4,11),d(5,11),d(6,11),d(7,11),d(8,15),d(9,15),d(10,12)];
 const ctx=dailyContext(daily,"2026-12-09");
 expect(ctx.pastSpikes).toBe(2);expect(ctx.pastSpikesFaded).toBe(1);expect(ctx.change5d).toBeCloseTo(100*(12/11-1));expect(ctx.avgDailyVolume).toBe(100);
});

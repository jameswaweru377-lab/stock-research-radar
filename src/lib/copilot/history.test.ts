import {expect,it} from "vitest";
import {historicalRisk} from "./history";
import {indicatorReadings} from "./indicator-readout";
it("never invents unavailable absolute statistics",()=>{
 expect(Object.keys(historicalRisk)).toEqual(["C","F"]);
 expect(historicalRisk.C.horizons[0]).toMatchObject({typicalWorstDropPercent:.6167,higherPercent:null,sampleSize:1381559});
 expect(historicalRisk.F.horizons[1]).toMatchObject({minutes:30,typicalWorstDropPercent:1.3933,adverseDifferencePoints:1.0372});
 expect(historicalRisk.F.horizons[2]).toMatchObject({minutes:60,meanMovePercent:null,typicalWorstDropPercent:null,sampleSize:null,adverseDifferencePoints:null});
 expect(Object.values(historicalRisk).every(r=>r.horizons.every(h=>h.higherPercent===null))).toBe(true);
});
it("labels indicators without a directional recommendation or fabricated track record",()=>{
 expect(indicatorReadings([]).every(i=>i.value===null)).toBe(true);
 const bars=Array.from({length:100},(_,i)=>({timestamp:new Date(i*60000).toISOString(),open:100+i,high:102+i,low:99+i,close:101+i,volume:1}));
 const r=indicatorReadings(bars);expect(r.find(i=>i.term==="RSI 14")).toMatchObject({value:100,words:"Buyers very strong lately (70+ is called “overbought”)"});expect(r.every(i=>i.historical.startsWith("Not measured yet"))).toBe(true);
});

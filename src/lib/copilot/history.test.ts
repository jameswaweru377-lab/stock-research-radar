import {expect,it} from "vitest";
import {historicalRisk} from "./history";
import {indicatorReadings} from "./indicator-readout";
it("never invents unavailable absolute statistics",()=>{
 expect(Object.keys(historicalRisk)).toEqual(["C","F"]);
 expect(historicalRisk.C.horizons[0]).toMatchObject({typicalWorstDropPercent:.62,higherPercent:null,sampleSize:null});
 expect(historicalRisk.F.horizons[0].typicalWorstDropPercent).toBe(1.03);
 expect(historicalRisk.F.horizons[2].adverseDifferencePoints).toBeNull();
});
it("labels indicators without a directional recommendation or fabricated track record",()=>{
 expect(indicatorReadings([]).every(i=>i.value===null)).toBe(true);
 const bars=Array.from({length:100},(_,i)=>({timestamp:new Date(i*60000).toISOString(),open:100+i,high:102+i,low:99+i,close:101+i,volume:1}));
 const r=indicatorReadings(bars);expect(r.find(i=>i.term==="RSI 14")).toMatchObject({value:100,words:"Strong, conventionally overbought"});expect(r.every(i=>i.historical.startsWith("Not measured yet"))).toBe(true);
});

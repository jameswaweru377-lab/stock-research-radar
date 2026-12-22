import {expect,it} from "vitest";
import {runCrossStockWalkForward} from "./cross-stock-walk-forward";
import {defaultPortfolioSettings} from "./strategy-portfolio";
const a=Array.from({length:501},(_,i)=>({timestamp:new Date(Date.UTC(2025,0,1+i)).toISOString(),open:100,high:101,low:99,close:100,volume:100}));
it("uses identical fold boundaries across symbols and skips gapped observations",()=>{
 const b=a.filter((_,i)=>i<30||i>=70).filter(x=>x!==a[310]);
 const report=runCrossStockWalkForward({AAA:a,BBB:b,CCC:a});
 expect(report.foldDates?.[0]).toEqual({start:a[250].timestamp.slice(0,10),end:a[299].timestamp.slice(0,10)});
 for(const m of report.metrics){
  expect(m.skippedGaps).toBe(m.horizon+1>11?11:m.horizon+1);
  expect(m.opportunities+m.skippedGaps).toBe(15*(50-m.horizon));
 }
});
it("keeps validated sessions, respects NYSE closures and refuses other feeds",()=>{
 const data={AAA:a,BBB:a,CCC:a};
 const options={asOf:"2026-04-14T19:59:00Z",source:"Alpaca IEX",adjustment:"split"};
 const result=runCrossStockWalkForward(data,options);
 expect(result.lastBar?.slice(0,10)).toBe("2026-04-13");
 expect(runCrossStockWalkForward(data,{...options,asOf:"2026-04-14T20:01:00Z"}).lastBar?.slice(0,10)).toBe("2026-04-14");
 expect(runCrossStockWalkForward(data,{...options,asOf:"2026-04-03T20:01:00Z"}).lastBar?.slice(0,10)).toBe("2026-04-02");
 expect(runCrossStockWalkForward(data,{...options,source:"SIP"}).status).toBe("insufficient-data");
});
it("reports unusable windows and does not roll past missing portfolio marks",()=>{
 const data=a.slice(0,251);
 const r=runCrossStockWalkForward({AAA:data,BBB:data,CCC:data},{horizons:[30],portfolio:defaultPortfolioSettings});
 expect(r.metrics[0].opportunities).toBe(0);
 expect(r.metrics[0].lastExitAt).toBeNull();
 expect(r.metrics[0].matchedBuyHoldAveragePct).toBeNull();
});
it("refuses unknown cutoffs and ignores forming bar perturbations for every horizon",()=>{
 const data={AAA:a,BBB:a,CCC:a},opts={source:"Alpaca IEX",adjustment:"split"};
 for(const asOf of ["","bad","2026-04-14","2026-04-14T12:30:00"]){
  expect(runCrossStockWalkForward(data,{...opts,asOf}).status).toBe("insufficient-data");
 }
 const options={...opts,asOf:"2026-04-14T19:59:59Z"};
 const perturbed=a.map(b=>b.timestamp.slice(0,10)>="2026-04-14"?{...b,open:990,high:990,low:990,close:990}:b);
 const baseline=runCrossStockWalkForward(data,options);
 expect(runCrossStockWalkForward({...data,AAA:perturbed},options)).toEqual(baseline);
 expect([...new Set(baseline.metrics.map(m=>m.horizon))]).toEqual([5,15,30]);
 for(const bad of [[...a].reverse(),[a[1],...a]]){
  expect(runCrossStockWalkForward({...data,BBB:bad},options).status).toBe("insufficient-data");
 }
});

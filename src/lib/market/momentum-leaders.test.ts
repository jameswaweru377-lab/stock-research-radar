import {expect,it} from "vitest";
import {momentumMetrics,momentumUniverse,passesMomentum,scoreLeaders,type DailyBar} from "./momentum-leaders";
import {buildQuality,parseFrame,parseTickers,recentQuarters} from "./sec-quality";
const series=(n:number,f:(i:number)=>number):DailyBar[]=>Array.from({length:n},(_,i)=>{const c=f(i);return {t:new Date(Date.UTC(2025,0,1)+i*86400000).toISOString(),o:c,h:c*1.01,l:c*0.99,c,v:1e6};});
const known={profitable:true,netIncomeTtm:1,revenueGrowth:.1,asOf:"CY2026Q3"};

it("a steady year-long climb passes and scores",()=>{
 const m=momentumMetrics(series(260,i=>20*Math.exp(0.002*i)+Math.sin(i)*0.05))!;
 expect(m.r12_1).toBeGreaterThan(0.4);expect(m.aboveTrend).toBe(true);expect(m.upMonths).toBeGreaterThanOrEqual(11);expect(m.smoothness).toBeGreaterThan(0.95);
 expect(passesMomentum(m,30,known)).toBe(true);
});
it("a long decline with a one-day spike does not pass",()=>{
 const m=momentumMetrics(series(260,i=>i===259?12:30*Math.exp(-0.003*i)))!;
 expect(m.r12_1).toBeLessThan(0);expect(passesMomentum(m,12,known)).toBe(false);
});
it("a loss-making company is left out, unknown profit is kept",()=>{
 const m=momentumMetrics(series(260,i=>20*Math.exp(0.002*i)))!;
 expect(passesMomentum(m,30,{...known,profitable:false})).toBe(false);
 expect(passesMomentum(m,30,{...known,profitable:null})).toBe(true);
});
it("needs 200 days of history",()=>{expect(momentumMetrics(series(150,()=>10))).toBeNull();});
it("scores 0-100 within the passing set",()=>{
 const a=momentumMetrics(series(260,i=>20*Math.exp(0.003*i)))!,b=momentumMetrics(series(260,i=>20*Math.exp(0.001*i)))!;
 const s=scoreLeaders([{m:a,id:"a"},{m:b,id:"b"}]);expect(s.find(x=>x.id==="a")!.score).toBeGreaterThan(s.find(x=>x.id==="b")!.score);
});
it("universe keeps liquid common stocks only",()=>{
 const u=momentumUniverse([{symbol:"AAA",name:"Good Co",session:{close:50,volume:1e6}},{symbol:"BBB",name:"Penny",session:{close:2,volume:1e9}},{symbol:"CCC",name:"Fund",etf:true,session:{close:50,volume:1e6}},{symbol:"DDDW",name:"Acme Warrants",session:{close:9,volume:1e7}},{symbol:"EEE",name:"Thin",session:{close:50,volume:100}}]);
 expect(u.map(r=>r.symbol)).toEqual(["AAA"]);
});
it("SEC quality: TTM profit from 4 complete quarters and YoY revenue",()=>{
 expect(recentQuarters(new Date("2026-12-09T00:00:00Z"),3)).toEqual(["CY2026Q3","CY2026Q2","CY2026Q1"]);
 expect(recentQuarters(new Date("2026-02-01T00:00:00Z"),1)).toEqual(["CY2025Q3"]);
 const quarters=["CY2026Q3","CY2026Q2","CY2026Q1","CY2025Q4","CY2025Q3","CY2025Q2"];
 const f=(pairs:[number,number][])=>parseFrame({data:pairs.map(([cik,val])=>({cik,val}))});
 const frames={NetIncomeLoss:{CY2026Q3:f([[1,5]]),CY2026Q2:f([[1,5],[2,-9]]),CY2026Q1:f([[1,5],[2,1]]),CY2025Q4:f([[1,-1],[2,1]]),CY2025Q3:f([[1,1]])},Revenues:{CY2026Q3:f([[1,120]]),CY2025Q3:f([[1,100]])}};
 const {byTicker,used}=buildQuality(parseTickers({"0":{cik_str:1,ticker:"AAA"},"1":{cik_str:2,ticker:"brk-b"}}),quarters,frames,1);
 expect(used).toEqual(["CY2026Q3","CY2026Q2","CY2026Q1","CY2025Q4"]);
 expect(byTicker.AAA).toMatchObject({profitable:true,netIncomeTtm:14});expect(byTicker.AAA.revenueGrowth).toBeCloseTo(0.2);
 expect(byTicker["BRK.B"]).toMatchObject({profitable:null,revenueGrowth:null});
});
it("SEC quality: derives Q4 from the annual report and falls back to the full year",()=>{
 const quarters=["CY2026Q3","CY2026Q2","CY2026Q1","CY2025Q4","CY2025Q3","CY2025Q2","CY2025Q1"];
 const f=(pairs:[number,number][])=>parseFrame({data:pairs.map(([cik,val])=>({cik,val}))});
 const frames={NetIncomeLoss:{CY2026Q3:f([[1,5],[3,-2]]),CY2026Q2:f([[1,5],[3,-2]]),CY2026Q1:f([[1,5],[3,-2]]),CY2025Q4:f([]),CY2025Q3:f([[1,2]]),CY2025Q2:f([[1,2]]),CY2025Q1:f([[1,2]])},
  "NetIncomeLoss:annual":{CY2025:f([[1,10],[3,-50],[4,7]])}};
 const {byTicker,used}=buildQuality(parseTickers({"0":{cik_str:1,ticker:"AAA"},"1":{cik_str:3,ticker:"LOSS"},"2":{cik_str:4,ticker:"YEAR"}}),quarters,frames,1);
 expect(used).toEqual(["CY2026Q3","CY2026Q2","CY2026Q1","CY2025Q4"]);
 expect(byTicker.AAA).toMatchObject({profitable:true,netIncomeTtm:19,asOf:"CY2026Q3"}); // 5+5+5+(10-2-2-2)
 expect(byTicker.LOSS).toMatchObject({profitable:false,netIncomeTtm:-50,asOf:"CY2025"}); // no 2025 Q1–Q3, so full year
 expect(byTicker.YEAR).toMatchObject({profitable:true,netIncomeTtm:7,asOf:"CY2025"});
});

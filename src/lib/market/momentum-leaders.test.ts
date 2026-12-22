import {expect,it} from "vitest";
import {momentumMetrics,momentumUniverse,passesMomentum,scoreLeaders,type DailyBar} from "./momentum-leaders";
import {buildQuality,parseFrame,parseFrameEnds,parseTickers,recentQuarters} from "./sec-quality";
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
it("needs 253 days of history",()=>{expect(momentumMetrics(series(150,()=>10))).toBeNull();});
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
it("SEC quality: fills the quarter inside an annual report for a year that ends in August or May",()=>{
 const quarters=["CY2026Q3","CY2026Q2","CY2026Q1","CY2025Q4","CY2025Q3","CY2025Q2","CY2025Q1","CY2024Q4"];
 const f=(pairs:[number,number][])=>parseFrame({data:pairs.map(([cik,val])=>({cik,val}))});
 const e=(pairs:[number,string][])=>parseFrameEnds({data:pairs.map(([cik,end])=>({cik,end}))});
 // MU-like (cik 1): year ends 27 Aug, so its CY Q3 is only in the annual report. ORCL-like (cik 2): year ends 31 May, CY Q2 missing.
 const frames={NetIncomeLoss:{CY2026Q3:f([[2,3]]),CY2026Q2:f([[1,6]]),CY2026Q1:f([[1,5],[2,3]]),CY2025Q4:f([[1,4],[2,3]]),CY2025Q3:f([[2,2]]),CY2025Q2:f([[1,2]]),CY2025Q1:f([[1,2],[2,2]]),CY2024Q4:f([[1,2],[2,2]])},
  "NetIncomeLoss:annual":{CY2026:f([[1,25],[2,11]]),CY2025:f([[1,8],[2,8]])},
  "NetIncomeLoss:annualEnd":{CY2026:e([[1,"2026-08-27"],[2,"2026-05-31"]]),CY2025:e([[1,"2025-08-28"],[2,"2025-05-31"]])}};
 const {byTicker}=buildQuality(parseTickers({"0":{cik_str:1,ticker:"MU"},"1":{cik_str:2,ticker:"ORCL"}}),quarters,frames,1);
 expect(byTicker.MU).toMatchObject({netIncomeTtm:25,asOf:"CY2026Q3"}); // Q3 = 25-(6+5+4) = 10; 10+6+5+4
 expect(byTicker.ORCL).toMatchObject({netIncomeTtm:12,asOf:"CY2026Q3"}); // Q2 = 11-(3+3+2) = 3; 3+3+3+3
 expect(byTicker.MU.netIncomePrevTtm).toBe(8); // 2025: Q3 = 8-(2+2+2)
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
it("separates 50% skip-month, 10% last month and 65% full year",()=>{
 const bars=series(253,i=>i<=231?100+50*i/231:150+15*(i-231)/21);
 const m=momentumMetrics(bars)!;
 expect(m.r12_1).toBeCloseTo(.5);expect(m.r1).toBeCloseTo(.1);expect(m.r12).toBeCloseTo(.65);
 expect(momentumMetrics(bars.slice(-200))).toBeNull();
 expect(momentumMetrics(bars.slice(-252))).toBeNull();
});

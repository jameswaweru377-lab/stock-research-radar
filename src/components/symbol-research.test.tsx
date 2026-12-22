import {describe,expect,it} from "vitest";
import {reportedEps,symbolFacts,periodReturn,periodSeries,withLivePoint} from "./symbol-research";
import type {SecResearchResult} from "../lib/sec/service";
import type {SecFinancialFact} from "../lib/sec/types";
import type {ChartBar} from "../lib/market/chart-intervals";
import type {ChartRange} from "../lib/market/chart-tools";
const date="2026-12-04";
const fact=(metric:string,start:string,end:string,value:number,unit="USD/shares",filed="2026-11-20"):SecFinancialFact=>({metric,label:metric,taxonomy:"us-gaap",tag:"test",unit,value,start,end,filed,form:"10-Q",fiscalYear:2026,fiscalPeriod:"Q",accession:null,frame:null,sourceUrl:"https://www.sec.gov/"});
const sec:Extract<SecResearchResult,{status:"ok"}>={status:"ok",source:"SEC",symbol:"NVDA",company:"NVIDIA",cik:"0001045810",retrievedAt:date+"T21:30:00Z",facts:[],ratios:[],filings:[],history:{dilutedEps:[fact("dilutedEps","2026-08-01","2026-10-31",2),fact("dilutedEps","2026-05-01","2026-07-31",1.5),fact("dilutedEps","2026-02-01","2026-04-30",1),fact("dilutedEps","2025-11-01","2026-01-31",0.5)],revenue:[fact("revenue","2025-02-01","2026-01-31",100e9,"USD")]},identity:{entityType:"operating",sic:"3674",sicDescription:"Semiconductors",listings:[{symbol:"NVDA",exchange:"Nasdaq"}]},ownership:{status:"ok",source:"SEC EDGAR Company Facts",checkedAt:date,latest:{shares:24e9,asOf:"2026-11-01",filed:"2026-11-20",form:"10-Q",accession:"test",taxonomy:"dei",tag:"EntityCommonStockSharesOutstanding",url:"https://www.sec.gov"},comparison:null,reason:"fixture"}};
const quote={symbol:"NVDA",price:138.81,change:-11.76,changePercent:-7.81,date,volume:345830000,source:"Completed SIP session" as const};
it("renders only reported market cap, trailing diluted EPS, P/E and FY revenue, each with date",()=>{
 expect(reportedEps(sec,date)).toMatchObject({basis:"TTM",value:5});
 expect(symbolFacts(sec,quote)).toEqual(expect.arrayContaining([expect.objectContaining({label:"Market cap (est.)"}),expect.objectContaining({label:"P/E (TTM)",value:"27.76×"}),expect.objectContaining({label:"EPS (TTM, diluted)",value:"5.00 USD"}),expect.objectContaining({label:"Revenue (FY)",value:"100B USD"})]));
 expect(symbolFacts(sec,quote).some(f=>f.label.includes("Net income"))).toBe(false);
});
it("does not invent a trailing quarter or a positive ratio from a loss",()=>{
 const incomplete={...sec,history:{dilutedEps:[...sec.history.dilutedEps.slice(0,3),fact("dilutedEps","2025-02-01","2026-01-31",-1)]}};
 expect(reportedEps(incomplete,date)).toMatchObject({basis:"FY",value:-1});
 expect(symbolFacts(incomplete,quote).some(f=>f.label.startsWith("P/E"))).toBe(false);
});
it("derives trailing EPS from FY plus this year-to-date minus last year's when no standalone Q4 is filed",()=>{
 const ytd={...sec,history:{dilutedEps:[fact("dilutedEps","2026-01-26","2026-10-25",4),fact("dilutedEps","2026-07-27","2026-10-25",1.6),fact("dilutedEps","2025-01-27","2025-10-26",2.9),fact("dilutedEps","2025-01-27","2026-01-25",4.9)]}};
 expect(reportedEps(ytd,date)).toMatchObject({basis:"TTM",asOf:"2026-10-25"});
 expect(reportedEps(ytd,date)!.value).toBeCloseTo(6);
 const noPrior={...ytd,history:{dilutedEps:ytd.history.dilutedEps.filter(f=>f.end!=="2025-10-26")}};
 expect(reportedEps(noPrior,date)).toMatchObject({basis:"FY",value:4.9});
});
it("fills every available multi-session range from the same verified chart endpoints",()=>{
 const bars:ChartBar[]=[];for(let t=Date.parse("2019-01-01");t<=Date.parse(date);t+=86400000){const d=new Date(t);if([0,6].includes(d.getUTCDay()))continue;const close=100+bars.length;bars.push({timestamp:d.toISOString(),close,open:close,high:close,low:close,volume:1});}
 for(const range of ["5D","1M","3M","6M","YTD","1Y","5Y","All"] as ChartRange[]){
  const series=periodSeries(bars,range);expect(series.length).toBeGreaterThan(1);expect(periodReturn(bars,range)).toBeCloseTo((series.at(-1)!.close/series[0].close-1)*100);
 }
 for(const [range,count] of Object.entries({"5D":5,"1M":21,"3M":63,"6M":126,"1Y":252,"2Y":504,"5Y":1260})){
  expect(periodSeries(bars,range as ChartRange)).toHaveLength(count+1);
  expect(periodReturn(bars,range as ChartRange)).toBeCloseTo((bars.at(-1)!.close/bars.at(-count-1)!.close-1)*100);
  expect(periodReturn(bars.slice(-count),range as ChartRange)).toBeNull();
 }
 expect(periodSeries(bars,"YTD")[0].timestamp.slice(0,10)).toBe("2025-12-31");
 expect(periodReturn(bars.filter(b=>b.timestamp.startsWith("2026")),"YTD")).toBeNull();
 expect(periodReturn(bars.slice(-2),"5Y")).toBeNull();
});

describe("period returns end at the live price", () => {
  const bar=(date:string,close:number)=>({timestamp:date+"T00:00:00Z",open:close,high:close,low:close,close,volume:1});
  // NVDA: 14 Dec 123.62 ... 21 Dec 141.44; today 22 Dec trades at 135.92 against a 141.45 previous close.
  const closes=[bar("2026-12-14",123.62),bar("2026-12-15",119.22),bar("2026-12-16",123.28),bar("2026-12-17",137.77),bar("2026-12-18",141.22),bar("2026-12-21",141.44)];
  it("adds today and measures five sessions back from it", () => {
    const points=withLivePoint(closes,{session:"2026-12-22",previousClose:141.45,delta:-5.53});
    expect(points).toHaveLength(7);
    expect(periodReturn(points,"5D")).toBeCloseTo((135.92/119.22-1)*100);
  });
  it("keeps the closes alone when today is already a close or the reference differs", () => {
    expect(withLivePoint(closes,{session:"2026-12-21",previousClose:141.22,delta:0.22})).toBe(closes);
    expect(withLivePoint(closes,{session:"2026-12-22",previousClose:14.145,delta:-0.5})).toBe(closes); // a split between them
    expect(withLivePoint(closes,null)).toBe(closes);
  });
});


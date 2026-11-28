import { describe, expect, it } from "vitest";
import type { CompanyResearch, PerformanceEvidence, StudioSnapshot } from "./types";
import { captureScoreArchive, validateScoreArchive, evaluateScoreArchives } from "./score-validation";

const generated = "2026-11-24T07:00:00.000Z";
const captured = new Date("2026-11-24T07:01:00.000Z");
const news = "2026-11-24T06:58:00.000Z";
function dates(start:string, n: number) {
 const out:string[]=[];
 for(let d=new Date(start+"T00:00:00Z");out.length<n;d=new Date(d.getTime()+86400000)) if(![0,6].includes(d.getUTCDay())) out.push(d.toISOString().slice(0,10));
 return out;
}
function performance(symbol:string, pts:{date:string,close:number}[], retrievedAt=generated):PerformanceEvidence {
 return {
  symbol, status:"ok",source:"Alpaca IEX daily",asOf:pts.at(-1)?.date??null,retrievedAt,adjustmentMethod:"split",reason:null,latestClose:pts.at(-1)?.close??null,
  returns:{"1d":1,"1w":1,"1m":2,"3m":3,"6m":4,"1y":5},
  points:pts,sma20:10,sma50:9,sma200:8,volatility:10,relativeVolume:1
 };
}
function company(symbol:string, p:PerformanceEvidence, score:number|null=80):CompanyResearch {
 return {symbol,name:"Private text not stored",sector:"Tech",industry:"Software",performance:p,fundamentals:{symbol,status:"ok",source:"SEC EDGAR",asOf:"2026-09-30",retrievedAt:p.retrievedAt,
 financialHealth:"Strong",valuation:"Mid-range multiple",financialScore:80,growthScore:80,valuationScore:80,revenueGrowth:1,profitGrowth:2,freeCashFlow:1,debtToAssets:.3,pe:20,reasons:["Not stored"],cautions:[],coverage:1},
 status:score===null?"under-review":"researched",score,reasons:["Do not archive raw narrative"],cautions:[]};
}
function snapshot():StudioSnapshot {
 const p=performance("SPY",[{date:"2026-11-23",close:100}]);
 return {generatedAt:generated,market:{benchmark:"SPY",performance:p,regime:"Bullish trend",summary:"private incidental",breadth:50},
 companies:[company("ANF",performance("ANF",[{date:"2026-11-23",close:50}])),company("NVDA",performance("NVDA",[{date:"2026-11-23",close:100}]),45),company("MRNA",performance("MRNA",[{date:"2026-11-23",close:10}]),null)],
 news:{status:"ok",source:"Alpaca News",retrievedAt:news,reason:null,items:[]},summary:"Do not store text",report:{title:"No text",bullets:[],status:"ready"},liveExecution:false};
}
function later(n=26) {
 const session=dates("2026-11-23",n);
 const current = new Date(session.at(-1)!+"T12:00:00Z"); current.setUTCDate(current.getUTCDate()+1);
 // Move to next weekday after the last observed session, without passing its expiry.
 const now=current;
 const stamp=new Date(now.getTime()-30000).toISOString();
 const series=(symbol:string,price:(i:number)=>number)=>performance(symbol,session.map((date,i)=>({date,close:price(i)})),stamp);
 const value:StudioSnapshot={...snapshot(),generatedAt:stamp,market:{...snapshot().market,performance:series("SPY",i=>100+i)},
  companies:[company("ANF",series("ANF",i=>200+2*i),0),company("NVDA",series("NVDA",i=>300+i),99)]};
 return {value,now};
}

describe("prospective score archives",()=>{
 it("archives only immutable fixed public fields from contemporaneous matched completed-session evidence",()=>{
  const out=captureScoreArchive(snapshot(),captured);
  expect(out).toMatchObject({version:1,rubric:"five-factor-v1",session:"2026-11-23",generatedAt:generated,capturedAt:captured.toISOString(),source:"Alpaca IEX daily",benchmarkClose:100,newsStatus:"ok",newsRetrievedAt:news});
  expect(out?.companies.find(c=>c.symbol==="ANF")).toMatchObject({status:"researched",score:80,close:50});
  expect(out?.companies.find(c=>c.symbol==="MRNA")).toMatchObject({status:"under-review",score:null});
  expect(Object.isFrozen(out)).toBe(true); expect(Object.isFrozen(out?.companies)).toBe(true);
  expect(Object.isFrozen(out?.companies[0])).toBe(true);
  expect(validateScoreArchive(JSON.parse(JSON.stringify(out)))).toEqual(out);
  expect(JSON.stringify(out)).not.toContain("Private text");
  expect(JSON.stringify(out)).not.toContain("Do not archive");
 });
 it("rejects prior-session ambiguity, stale/future snapshot, unknown keys and duplicate symbols",()=>{
  const s=snapshot();
  expect(captureScoreArchive(s,new Date("2026-11-25T07:00:00Z"))).toBeNull();
  expect(captureScoreArchive({...s,generatedAt:"2026-11-24T07:02:00.000Z"},captured)).toBeNull();
  expect(captureScoreArchive({...s,market:{...s.market,performance:{...s.market.performance,source:"unrecognized"}}},captured)).toBeNull();
  expect(captureScoreArchive({...s,companies:[s.companies[0],s.companies[0]]},captured)).toBeNull();
  const a=captureScoreArchive(s,captured)!;
  expect(validateScoreArchive({...a,watchlist:["ANF"]})).toBeNull();
  expect(validateScoreArchive({...a,companies:[{...a.companies[0],rawNews:[]}]})).toBeNull();
  expect(validateScoreArchive({...a,capturedAt:"2026-11-24T06:50:00.000Z"})).toBeNull();
 });
 it("withholds scores when news or fundamental or price evidence fails rather than inventing zero",()=>{
  const s=snapshot();
  const stale=captureScoreArchive({...s,news:{...s.news,retrievedAt:"2026-11-23T00:00:00Z"}},captured);
  expect(stale?.companies.find(c=>c.symbol==="ANF")).toMatchObject({score:null,status:"insufficient"});
  expect(stale?.newsStatus).toBe("unavailable");
  const bad=snapshot(); bad.companies[0].fundamentals.retrievedAt="2026-11-25T07:00:00Z";
  expect(captureScoreArchive(bad,captured)?.companies[0].score).toBeNull();
  const contradiction=snapshot();
  contradiction.news.items=[{id:"test-event",headline:"Fixture",summary:"",publishedAt:news,source:"Fixture",url:null,symbols:["ANF"],category:"leadership",material:true}];
  expect(captureScoreArchive(contradiction,captured)?.companies[0]).toMatchObject({status:"under-review",score:null});
  const incomplete=snapshot(); incomplete.companies[0].fundamentals.financialScore=null;
  expect(captureScoreArchive(incomplete,captured)?.companies[0]).toMatchObject({status:"insufficient",score:null});
  const mismatched=snapshot(); mismatched.companies[0].performance.symbol="WRONG";
  expect(captureScoreArchive(mismatched,captured)?.companies[0]).toMatchObject({score:null,close:null});
 });
});

describe("future price-only outcomes",()=>{
 it("starts strictly after NY capture date, uses archived score not later score, later same-vintage close-to-close and matched SPY intervals",()=>{
  const a=captureScoreArchive(snapshot(),captured)!;
  const {value,now}=later(26);
  const report=evaluateScoreArchives([a],value,now);
  expect(report).toMatchObject({archiveCount:1,scoredObservations:2,unscoredObservations:1,invalidArchives:0,compositeValidated:false,liveExecution:false});
  const h=report.horizons.find(h=>h.sessions===5)!;
  expect(h).toMatchObject({matured:2,pending:0,unavailable:0,distinctCaptureSessions:1,sampleStatus:"insufficient"});
  // Archived close was 50, future anchor index 2 is 204 (Nov 25), outcome index 7 is 214.
  const top=h.bands.find(x=>x.band==="75-100")!;
  expect(top.count).toBe(1);
  expect(top.meanReturn).toBeCloseTo((214/204-1)*100);
  expect(top.meanBenchmarkReturn).toBeCloseTo((107/102-1)*100);
  expect(top.meanExcessReturn).toBeCloseTo(0);
  expect(h.bands.find(x=>x.band==="0-49")?.count).toBe(1);
  expect(report.horizons.find(x=>x.sessions===20)?.matured).toBe(2);
 });
 it("reports pending not hypothetical outcomes before horizon maturity",()=>{
  const a=captureScoreArchive(snapshot(),captured)!;
  const {value,now}=later(4);
  const r=evaluateScoreArchives([a],value,now);
  expect(r.horizons.map(h=>[h.matured,h.pending,h.unavailable,h.meanExcessReturn])).toEqual([[0,2,0,null],[0,2,0,null]]);
 });
 it("rejects stale, missing, mismatched, duplicate, or changed source evidence",()=>{
  const a=captureScoreArchive(snapshot(),captured)!;
  const {value,now}=later(26);
  let r=evaluateScoreArchives([a,a],value,now);
  expect(r.archiveCount).toBe(0); expect(r.invalidArchives).toBe(2);
  const broken=structuredClone(value);
  broken.companies[0].performance.points.splice(4,1);
  broken.companies[1].performance.source="different provider";
  r=evaluateScoreArchives([a],broken,now);
  expect(r.horizons[0]).toMatchObject({matured:0,unavailable:2});
  const stale=structuredClone(value); stale.market.performance.status="stale";
  expect(evaluateScoreArchives([a],stale,now).horizons[0]).toMatchObject({matured:0,unavailable:2});
 });
 it("never reports evidence qualification even when summaries contain real observations",()=>{
  const {value,now}=later(26);
  const r=evaluateScoreArchives([],value,now);
  expect(r.archiveCount).toBe(0); expect(r.compositeValidated).toBe(false);
  expect(r.horizons[0].meanExcessReturn).toBeNull();
  expect(r.horizons[0].bands.every(b=>b.meanExcessReturn===null)).toBe(true);
 });
});

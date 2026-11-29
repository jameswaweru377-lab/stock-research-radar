import { afterEach, describe, expect, it, vi } from "vitest";
import { isMonitorEvidence, applyNewsMonitor, createNewsMonitor, initialMonitorReading, updateMonitorReading, MIN_NEWS_INTERVAL, type MonitorReading } from "./news-monitor";
import { baselineNewsSymbols } from "./news-scope";
import type { CompanyResearch, NewsEvidence, NewsItem, StudioSnapshot } from "./types";
const at = "2026-11-29T01:00:00Z";
const timestamp = Date.parse(at);
const item = (overrides: Partial<NewsItem> = {}): NewsItem => ({id:"event-1", headline:"Nvidia CEO resigns", summary:"", source:"Publisher", publishedAt:at, url:null, symbols:["NVDA"], category:"leadership", material:true, ...overrides});
const evidence = (overrides: Partial<NewsEvidence> = {}): NewsEvidence => ({status:"ok", source:"Alpaca News", retrievedAt:at, reason:"Provider delay unknown; bounded page.", items:[], ...overrides});
const profile = (symbol:string, status:CompanyResearch["status"] = "researched") => ({symbol,name:symbol,status,score:status==="researched"?80:null,reasons:[],cautions:[]}) as unknown as CompanyResearch;
const snapshot = {generatedAt:at,market:{regime:"Bullish trend",summary:"Tracked benchmark."},companies:[profile("NVDA"),profile("AAPL"),profile("MRNA","under-review"),profile("JPM","insufficient")],news:evidence(),summary:"Original",report:{title:"Daily",status:"ready",bullets:[]},liveExecution:false} as unknown as StudioSnapshot;
function checked(news:NewsEvidence|null, previous:MonitorReading=initialMonitorReading, ms=timestamp+60_000){
 return updateMonitorReading(previous, news, ms);
}

describe("news-only review overlay",()=>{
 it("withholds the affected rank without interpreting a headline as price direction or changing other scores",()=>{
  const reading=checked(evidence({items:[item({unconfirmedSymbols:["NVDA"]})]}));
  const projection=applyNewsMonitor(snapshot, reading);
  expect(projection.companies.find(c=>c.symbol==="NVDA")).toMatchObject({status:"under-review",score:null,cautions:[expect.stringMatching(/unconfirmed.*Nvidia CEO resigns/i)]});
  expect(projection.companies.find(c=>c.symbol==="AAPL")?.score).toBe(80);
  expect(projection.companies.find(c=>c.symbol==="MRNA")?.status).toBe("under-review");
  expect(projection.companies.find(c=>c.symbol==="JPM")?.score).toBeNull();
  expect(projection.generatedAt).toBe(at);
  expect(snapshot.companies[0].score).toBe(80);
  expect(projection.report.bullets.join(" ")).not.toContain("Highest research priority in this tracked sample: NVDA");
 });
 it("retains review flags when a limited followup page no longer contains the event",()=>{
  const first=checked(evidence({items:[item()]}));
  const next=checked(evidence({retrievedAt:new Date(timestamp+120_000).toISOString()}),first,timestamp+120_000);
  expect(applyNewsMonitor(snapshot,next).companies.find(c=>c.symbol==="NVDA")?.status).toBe("under-review");
 });
 it("withholds all comparable scores if a news check is unavailable or too old, while retaining possible events",()=>{
  for(const news of [null,evidence({status:"unavailable",items:[item()]}),evidence({retrievedAt:new Date(timestamp-10*60_000).toISOString(),items:[item()]})]){
   const reading=checked(news);
   expect(reading.state).toBe("failed");
   const projection=applyNewsMonitor(snapshot,reading);
   expect(projection.companies.every(c=>c.score===null)).toBe(true);
   expect(projection.report.status).toBe("partial");
   expect(projection.news.status).toBe("unavailable");
  }
 });
 it("never creates a new score or clears the server's existing gates after an available check",()=>{
  const reading=checked(evidence());
  expect(applyNewsMonitor(snapshot,reading).companies.find(c=>c.symbol==="MRNA")?.status).toBe("under-review");
  expect(applyNewsMonitor(snapshot,reading).companies.find(c=>c.symbol==="JPM")?.status).toBe("insufficient");
  expect(applyNewsMonitor(snapshot,initialMonitorReading)).toBe(snapshot);
 });
});

describe("visible-only minute interval scheduler",()=>{
 afterEach(()=>vi.useRealTimers());
 function setup(request:(signal:AbortSignal)=>Promise<NewsEvidence|null>){
   vi.useFakeTimers({now:timestamp});
   let visible=true, listener=()=>{};
   const publish=vi.fn();
   const poll=createNewsMonitor({request,publish,visible:()=>visible,subscribeVisibility:cb=>{listener=cb;return ()=>{listener=()=>{}};},throttle:{notBefore:0}});
   return {poll,publish,visibility:(value:boolean)=>{visible=value;listener();}};
 }
 it("does not overlap, polls no faster than one minute, aborts when hidden and stops on dispose",async()=>{
  const signals:AbortSignal[]=[];
  const request=vi.fn((signal:AbortSignal)=>{signals.push(signal);return Promise.resolve(evidence({retrievedAt:new Date().toISOString()}));});
  const {poll,visibility}=setup(request);
  await vi.advanceTimersByTimeAsync(0);
  expect(request).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(MIN_NEWS_INTERVAL-1);
  expect(request).toHaveBeenCalledTimes(1);
  visibility(false);
  await vi.advanceTimersByTimeAsync(2*MIN_NEWS_INTERVAL);
  expect(request).toHaveBeenCalledTimes(1);
  visibility(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(request).toHaveBeenCalledTimes(2);
  poll();
  await vi.advanceTimersByTimeAsync(5*MIN_NEWS_INTERVAL);
  expect(request).toHaveBeenCalledTimes(2);
 });
 it("aborts an outstanding check on hide and preserves cooldown after re-show",async()=>{
  const signals:AbortSignal[]=[];
  const request=vi.fn((signal:AbortSignal)=>{signals.push(signal);return new Promise<NewsEvidence|null>(resolve=>signal.addEventListener("abort",()=>resolve(null),{once:true}));});
  const {poll,visibility}=setup(request);
  await vi.advanceTimersByTimeAsync(0);
  visibility(false);
  expect(signals[0].aborted).toBe(true);
  visibility(true);
  await vi.advanceTimersByTimeAsync(1000);
  expect(request).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(MIN_NEWS_INTERVAL-1000);
  expect(request).toHaveBeenCalledTimes(2);
  poll();expect(signals[1].aborted).toBe(true);
 });
 it("backs off on failures and times out hung requests",async()=>{
  const request=vi.fn(async()=>null);
  const {poll,publish}=setup(request);
  await vi.advanceTimersByTimeAsync(MIN_NEWS_INTERVAL);
  expect(request).toHaveBeenCalledTimes(1);
  expect(publish).toHaveBeenCalledWith(expect.objectContaining({state:"failed"}));
  await vi.advanceTimersByTimeAsync(MIN_NEWS_INTERVAL);
  expect(request).toHaveBeenCalledTimes(2);
  poll();
  const hung=vi.fn((signal:AbortSignal)=>new Promise<NewsEvidence|null>(resolve=>signal.addEventListener("abort",()=>resolve(null),{once:true})));
  const second=setup(hung);
  await vi.advanceTimersByTimeAsync(15_000);
  expect(second.publish).toHaveBeenCalledWith(expect.objectContaining({state:"failed"}));
  second.poll();
 });
});

it("holds a discovered company when its scope disappears, and accepts newly scoped material news",()=>{
 const newProfile={...profile("NEW"),discovery:{sampleDate:"2026-11-29",cik:"0000000012",exchange:"NYSE"}};
 const expanded={...snapshot,companies:[...snapshot.companies,newProfile]};
 const reading=checked(evidence({coveredSymbols:[...baselineNewsSymbols]}));
 expect(applyNewsMonitor(expanded,reading).companies.find(c=>c.symbol==="NEW")?.score).toBeNull();
 const flagged=checked(evidence({coveredSymbols:[...baselineNewsSymbols,"NEW"],items:[item({symbols:["NEW"]})]}));
 expect(applyNewsMonitor(expanded,flagged).companies.find(c=>c.symbol==="NEW")).toMatchObject({status:"under-review",score:null});
 const invalid=evidence({coveredSymbols:42 as unknown as string[]});
 expect(isMonitorEvidence(invalid)).toBe(false);
});

it("accepts a bounded forty-company universe's explicit coverage, rejecting overflow",()=>{
 const extra=Array.from({length:20},(_,i)=>"NEW"+i);
 const scope=[...baselineNewsSymbols,...extra];
 expect(isMonitorEvidence(evidence({coveredSymbols:scope}))).toBe(true);
 expect(isMonitorEvidence(evidence({coveredSymbols:[...scope,"EXTRA"]}))).toBe(false);
});

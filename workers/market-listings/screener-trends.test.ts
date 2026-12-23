import {describe,expect,it,vi} from "vitest";
import {trendAnchors,priceTrendReturns} from "../../src/lib/studio/market-table-metrics";
import {fetchTrendBatch} from "./screener-trends";
describe("screener trend evidence",()=>{
 it("uses five trading sessions, two calendar weeks and clamped calendar-month/year boundaries",()=>{
  expect(trendAnchors("2026-12-22")).toEqual({fiveDay:"2026-12-15",fortnight:"2026-12-08",halfYear:"2026-06-22",yearReturn:"2025-12-22",twoYear:"2024-12-20"});
  expect(trendAnchors("2026-08-31")?.halfYear).toBe("2026-02-27");
 });
 it("computes signed split-adjusted price returns, never fills absent or invalid anchors or mismatched latest basis",()=>{
  expect(priceTrendReturns(100,100,{fiveDay:80,fortnight:125,halfYear:null,yearReturn:0,twoYear:50})).toEqual({fiveDay:25,fortnight:expect.closeTo(-20),halfYear:null,yearReturn:null,twoYear:100});
  expect(priceTrendReturns(100,50,{fiveDay:40,fortnight:40,halfYear:40,yearReturn:40,twoYear:40})).toBeNull();
 });
});

const env={ALPACA_API_KEY:"fixture",ALPACA_API_SECRET:"fixture"},session="2026-12-22";
const dates=trendAnchors(session)!;
const bar=(date:string,close:number)=>({t:date+"T00:00:00"+(date.includes("-06-")?"-04:00":"-05:00"),o:close,h:close,l:close,c:close,v:1000});
it("requests exact endpoints and split-adjusted SIP on the session's symbol basis, excludes IPO gaps and changed closes",async()=>{
 const captured:URL[]=[];
 const fetcher=vi.fn<typeof fetch>(async input=>{
  const url=new URL(String(input));captured.push(url);
  const day=url.searchParams.get("start")!.slice(0,10);
  const close=day===session?100:day===dates.fiveDay?80:day===dates.fortnight?125:day===dates.twoYear?50:90;
  return Response.json({bars:{SPY:[bar(day,500)],A:[bar(day,close)],B:day===session?[bar(day,50)]:[],C:day===dates.twoYear?[]:[bar(day,100)]},next_page_token:null});
 });
 const result=await fetchTrendBatch(env,[{symbol:"A",close:100},{symbol:"B",close:100},{symbol:"C",close:100}],session,dates,fetcher,async()=>{});
 expect(captured).toHaveLength(6);
 expect(captured.map(url=>url.searchParams.get("start")?.slice(0,10))).toEqual([session,...Object.values(dates)]);
 expect(captured.every(url=>url.searchParams.get("feed")==="sip"&&url.searchParams.get("adjustment")==="split"&&url.searchParams.get("asof")===session&&url.searchParams.get("end")?.slice(0,10)===url.searchParams.get("start")?.slice(0,10))).toBe(true);
 expect(result.A.returns).toMatchObject({fiveDay:25,fortnight:expect.closeTo(-20),twoYear:100});
 expect(result.B).toBeUndefined();
 expect(result.C.returns.twoYear).toBeNull();
});
it("fails closed on incomplete provider pages or missing exact benchmark sessions, with no retry fanout",async()=>{
 for(const payload of [{bars:{SPY:[bar(session,500)]},next_page_token:"more"},{bars:{A:[bar(session,100)]},next_page_token:null}]){
  const fetcher=vi.fn<typeof fetch>(async()=>Response.json(payload));
  await expect(fetchTrendBatch(env,[{symbol:"A",close:100}],session,dates,fetcher,async()=>{})).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(1);
 }
});

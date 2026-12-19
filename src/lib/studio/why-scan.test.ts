import {describe,expect,it} from "vitest";
import {candidateCount,classifyScan,scanPool} from "./why-scan";
const now=new Date("2026-12-15T20:30:00Z");
const item=(over={})=>({headline:"ZZZT signs supply deal",source:"PR wire",publishedAt:"2026-12-15T18:00:00Z",symbols:["ZZZT"],...over});
describe("classifyScan",()=>{
 it("tags a recent headline",()=>{expect(classifyScan("ZZZT",undefined,[item()],now)).toMatchObject({kind:"news",label:"News"});});
 it("ignores old news, other tickers and unconfirmed associations",()=>{
  expect(classifyScan("ZZZT",undefined,[item({publishedAt:"2026-12-13T18:00:00Z"}),item({symbols:["ZZZY"]}),item({unconfirmedSymbols:["ZZZT"]})],now).kind).toBe("none");
 });
 it("prefers an SEC filing",()=>{
  const facts={risk:{recent:[{form:"8-K",date:"2026-12-15",items:[],label:"Material agreement",url:""}]}} as never;
  expect(classifyScan("ZZZT",facts,[item()],now)).toMatchObject({kind:"sec",label:"8-K"});
 });
 it("says unknown when nothing could be read",()=>{expect(classifyScan("ZZZT",undefined,null,now).kind).toBe("unknown");});
 it("does not claim there is no news when only the SEC facts could be read",()=>{
  const facts={risk:{recent:[]}} as never;
  expect(classifyScan("ZZZT",facts,null,now).kind).toBe("unknown");
 });
 it("counts candidates",()=>{expect(candidateCount([classifyScan("ZZZT",undefined,[item()],now),classifyScan("QQQQ",undefined,[],now)])).toBe(1);});
});
describe("scanPool",()=>{
 it("orders and dedupes, dropping bad symbols",()=>{
  const pool=scanPool({watchlist:["XYZ","nvda"],ranked:["NVDA","ABC"],shown:["ABC","DEF!"]});
  expect(pool.slice(0,2)).toEqual(["XYZ","NVDA"]);expect(pool).toContain("ABC");expect(pool).not.toContain("DEF!");expect(new Set(pool).size).toBe(pool.length);
 });
 it("caps the pool",()=>{expect(scanPool({shown:Array.from({length:200},(_,i)=>"S"+i)},50)).toHaveLength(50);});
});

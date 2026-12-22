import {afterEach,describe,expect,it,vi} from "vitest";
import {answerWhy} from "./why-moving.server";
const bars=Array.from({length:60},(_,i)=>({timestamp:new Date(Date.parse("2026-12-15T19:30:00Z")+i*60_000).toISOString(),open:10,high:10,low:10,close:10+(i>40?0.5:0),volume:100}));
afterEach(()=>vi.unstubAllGlobals());
describe("answerWhy",()=>{
 it("never calls an AI or the network when nothing could explain the move",async()=>{
  const fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);
  const out=await answerWhy({symbol:"ZZZT",now:new Date("2026-12-15T20:30:00Z"),bars,spyBars:[],news:[],filings:[]});
  expect(out.by).toBe("rules");expect(out.answer).toMatch(/Reason: No verified reason found\./);
  expect(fetchMock).not.toHaveBeenCalled();
 });
 it("falls back to the refusal when Luna is switched off but a cause exists",async()=>{
  const out=await answerWhy({symbol:"ZZZT",now:new Date("2026-12-15T20:30:00Z"),bars,spyBars:[],news:[{headline:"ZZZT signs deal",source:"PR",publishedAt:"2026-12-15T19:55:00Z",symbols:["ZZZT"]}],filings:[]});
  expect(out.status).toBe("disabled");expect(out.answer).toMatch(/No verified reason found/);
 });
});
it("keeps a finance headline in evidence without generating a contract or paid request",async()=>{
 const fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);
 const out=await answerWhy({symbol:"ZZZT",now:new Date("2026-12-15T20:30:00Z"),bars,spyBars:[],news:[{headline:"ZZZT names a new finance chief",source:"wire",publishedAt:"2026-12-15T19:55:00Z",symbols:["ZZZT"]}],filings:[]});
 expect(out.answer).toContain("No verified reason found");
 expect(out.answer).not.toContain("$9B");
 expect(out.evidence.some(e=>e.text.includes("finance chief"))).toBe(true);
 expect(fetchMock).not.toHaveBeenCalled();
});

import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
const {privateEnabled,ownerFor}=vi.hoisted(()=>({privateEnabled:vi.fn(),ownerFor:vi.fn()}));
vi.mock("@/lib/private-session",()=>({privateEnabled,ownerFor,accessCookie:"radar-access"}));
const {archive}=vi.hoisted(()=>({archive:vi.fn()}));
vi.mock("../../../../lib/studio/score-archive-r2",()=>({archiveBucket:archive}));
import {gzipSync} from "node:zlib";
import history from "../../../../data/long-history.json";
import {GET} from "./route";
const url="https://example.test/api/market/long-history-test";
beforeEach(()=>{privateEnabled.mockReturnValue(true);ownerFor.mockResolvedValue({id:"owner"});});
afterEach(()=>vi.resetAllMocks());
describe("long-history test endpoint",()=>{
 it("rejects a visitor who is not the owner",async()=>{
  expect((await GET(new Request(url))).status).toBe(401);
 });
 it("returns results for the owner and never the prices",async()=>{
  const response=await GET(new Request(url,{headers:{cookie:"radar-access=owner-token"}}));
  expect(response.status).toBe(200);
  const text=await response.text(),data=JSON.parse(text);
  expect(data.test.from).toBe("2021-01-04");
  expect(data.test.rows.map((r:{symbol:string})=>r.symbol)).toEqual(["SPY","QQQ","NVDA","AAPL","MSFT","AMD","GOOGL","AMZN","META","TSLA","AVGO","JPM","XOM","JNJ","WMT","IWM","DIA","XLF","XLE","XLK","TLT","GLD","NFLX","MU","ORCL"]);
  expect(text.length).toBeLessThan(40000);
 });
});
describe("single-stock mode",()=>{
 const owner={headers:{cookie:"radar-access=owner-token"}};
 it("returns one stock's report for the ticker box, without curves",async()=>{
  const data=await (await GET(new Request(url+"?symbol=nvda",owner))).json();
  expect(data.report.symbol).toBe("NVDA");
  expect(data.report.from<"2012-01-01").toBe(true);
  expect(data.report.results.every((r:{equity:unknown[]})=>r.equity.length===0)).toBe(true);
 });
 it("says so when a stock is not stored",async()=>{
  expect((await GET(new Request(url+"?symbol=INTC",owner))).status).toBe(404);
 });
});

describe("R2 history store",()=>{
 const owner={headers:{cookie:"radar-access=owner-token"}};
 const files:Record<string,Buffer>={
  "history/v1/index.json":Buffer.from(JSON.stringify({symbols:{AAA:{chunk:"chunk-01.json.gz",first:"2011-01-03",last:"2026-12-17",rows:1},BBB:{chunk:"chunk-01.json.gz",first:"2011-01-03",last:"2026-12-17",rows:1}}})),
  "history/v1/chunk-01.json.gz":gzipSync(JSON.stringify({bars:{AAA:history.bars.NVDA,BBB:history.bars.AAPL}})),
 };
 const bucket={get:async(k:string)=>files[k]?{arrayBuffer:async()=>files[k].buffer.slice(files[k].byteOffset,files[k].byteOffset+files[k].byteLength)}:null};
 it("serves a symbol that is only in R2",async()=>{
  archive.mockReturnValue(bucket);
  const data=await (await GET(new Request(url+"?symbol=aaa",owner))).json();
  expect(data.report.symbol).toBe("AAA");
 });
 it("returns one page of stocks, without the SPY helper row",async()=>{
  archive.mockReturnValue(bucket);
  const response=await GET(new Request(url+"?page=0",owner)),data=await response.json();
  expect(response.status).toBe(200);
  expect([data.page,data.pages,data.total]).toEqual([0,1,2]);
  expect(data.test.rows.map((r:{symbol:string})=>r.symbol)).toEqual(["AAA","BBB"]);
  expect(data.source).toContain("download date and file fingerprint not recorded");
 });
 it("rejects a page that does not exist",async()=>{
  archive.mockReturnValue(bucket);
  expect((await GET(new Request(url+"?page=5",owner))).status).toBe(400);
 });
 it("says the store is unreachable when R2 cannot be read, and still serves the bundled 25",async()=>{
  archive.mockReturnValue(undefined);
  expect((await GET(new Request(url+"?page=0",owner))).status).toBe(503);
  expect((await GET(new Request(url+"?symbol=NVDA",owner))).status).toBe(200);
 });
});

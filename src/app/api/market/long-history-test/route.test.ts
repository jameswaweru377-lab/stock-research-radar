import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
const {privateEnabled,ownerFor}=vi.hoisted(()=>({privateEnabled:vi.fn(),ownerFor:vi.fn()}));
vi.mock("@/lib/private-session",()=>({privateEnabled,ownerFor,accessCookie:"radar-access"}));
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

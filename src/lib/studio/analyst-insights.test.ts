import { describe,expect,it } from "vitest";
import { analystReports } from "./analyst-insights";
import type { NewsEvidence,NewsItem } from "./types";
const now=new Date("2026-11-29T10:00:00Z");
const item:NewsItem={id:"1",headline:"Broker upgrades Apple to Buy and raises price target",summary:"",publishedAt:"2026-11-28T10:00:00Z",source:"Provider",url:"https://example.com/report",symbols:["AAPL"],category:"other",material:false};
const news:NewsEvidence={status:"ok",source:"Alpaca News",retrievedAt:now.toISOString(),reason:null,items:[item,{...item,id:"2",symbols:["MSFT"]},{...item,id:"3",unconfirmedSymbols:["AAPL"]},{...item,id:"4",headline:"Apple launches a new product"},{...item,id:"5",publishedAt:"2026-11-30T00:00:00Z"}]};
describe("analyst report evidence",()=>{
 it("only returns issuer-linked dated rating reports; never derives consensus from news",()=>{
  expect(analystReports("AAPL",news,now).map(x=>x.id)).toEqual(["1"]);
  expect(analystReports("AAPL",{...news,status:"unavailable"},now)).toEqual([]);
 });
});

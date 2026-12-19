import {describe,it,expect} from "vitest";
import {combineCompanyNews} from "./company-news";
import type {NewsEvidence,NewsItem} from "./types";
import type {FinnhubEvidence,FinnhubRow} from "./finnhub-evidence";
const now=new Date("2026-12-19T20:00:00Z");
const item=(o:Partial<NewsItem>={}):NewsItem=>({id:"1",headline:"SoundHound reports results",summary:"",publishedAt:"2026-12-19T12:00:00Z",source:"Wire",url:"https://example.com/results",symbols:["SOUN"],material:true,category:"earnings",...o});
const row=(o:Partial<FinnhubRow>={}):FinnhubRow=>({id:"2",label:"SoundHound reports results",date:"2026-12-19T13:00:00Z",fields:[{label:"Publisher",value:"Wire"}],url:"https://example.com/results?utm_source=feed",...o});
const a=(items:NewsItem[],status:NewsEvidence["status"]="ok"):NewsEvidence=>({status,source:"Alpaca News",reason:null,retrievedAt:now.toISOString(),items});
const f=(rows:FinnhubRow[],status:FinnhubEvidence["status"]="ok"):FinnhubEvidence=>({category:"company-news",source:"Finnhub",sourceUrl:"https://finnhub.io/docs/api/company-news",status,asOf:now.toISOString(),retrievedAt:now.toISOString(),rows});
describe("company news",()=>{
 it("merges providers by link and equivalent headline, sorts newest first, and keeps review flags",()=>{
  const result=combineCompanyNews("SOUN",a([item(),item({id:"3",headline:"Other company",symbols:["AAPL"]}),item({id:"4",headline:"New product",url:null,publishedAt:"2026-12-19T15:00:00Z"})]),f([row(),row({id:"5",label:"NEW PRODUCT!",date:"2026-12-19T16:00:00Z",url:"https://example.com/new"}),row({id:"6",label:"Older news",date:"2026-12-18T10:00:00Z",url:"https://example.com/old"})]),now);
  expect(result.items.map(x=>x.headline)).toEqual(["NEW PRODUCT!","SoundHound reports results","Older news"]);
  expect(result.items[1]).toMatchObject({providers:["Finnhub","Alpaca"],review:true});
  expect(result.items[0].url).toBe("https://example.com/new");
 });
 it("ignores market-wide or invalid Finnhub rows and future timestamps",()=>{
  expect(combineCompanyNews("SOUN",null,{...f([row()]),category:"market-news"},now).items).toEqual([]);
  expect(combineCompanyNews("SOUN",a([item({publishedAt:"2026-12-20T00:00:00Z"})]),f([row({url:"javascript:alert(1)"})]),now).items).toEqual([]);
 });
 it("reports separate status and still renders successful provider",()=>{
  const first=combineCompanyNews("SOUN",a([],"unavailable"),f([row()],"partial"),now);
  expect(first).toMatchObject({alpaca:{status:"unavailable"},finnhub:{status:"partial"},items:[{providers:["Finnhub"]}]});
  const second=combineCompanyNews("SOUN",a([item()]),f([],"disabled"),now);
  expect(second).toMatchObject({alpaca:{status:"ok"},finnhub:{status:"disabled"},items:[{providers:["Alpaca"]}]});
  expect(combineCompanyNews("SOUN",a([]),f([],"empty"),now)).toMatchObject({items:[],alpaca:{status:"empty"},finnhub:{status:"empty"}});
 });
});

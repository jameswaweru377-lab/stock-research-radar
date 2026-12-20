import {describe,it,expect} from "vitest";
import {combineCompanyNews,isCompanyCatalyst,companyEvent} from "./company-news";
import type {NewsEvidence,NewsItem} from "./types";
import type {FinnhubEvidence,FinnhubRow} from "./finnhub-evidence";
const now=new Date("2026-12-19T20:00:00Z");
const item=(o:Partial<NewsItem>={}):NewsItem=>({id:"1",headline:"SoundHound reports results",summary:"",publishedAt:"2026-12-19T12:00:00Z",source:"Wire",url:"https://example.com/results",symbols:["SOUN"],material:true,category:"earnings",...o});
const row=(o:Partial<FinnhubRow>={}):FinnhubRow=>({id:"2",label:"SoundHound reports results",date:"2026-12-19T13:00:00Z",fields:[{label:"Publisher",value:"Wire"}],url:"https://example.com/results?utm_source=feed",...o});
const a=(items:NewsItem[],status:NewsEvidence["status"]="ok"):NewsEvidence=>({status,source:"Alpaca News",reason:null,retrievedAt:now.toISOString(),items});
const f=(rows:FinnhubRow[],status:FinnhubEvidence["status"]="ok"):FinnhubEvidence=>({category:"company-news",source:"Finnhub",sourceUrl:"https://finnhub.io/docs/api/company-news",status,asOf:now.toISOString(),retrievedAt:now.toISOString(),rows});
describe("company news",()=>{
 it("prioritizes financial events over newer analyst commentary",()=>{
  expect(companyEvent("Nvidia raises annual revenue guidance").priority).toBe("high");
  expect(companyEvent("Nvidia CEO fired").priority).toBe("high");
  expect(companyEvent("Analyst raises Nvidia price target").priority).toBe("moderate");
  const result=combineCompanyNews("NVDA",null,f([
   row({label:"Analyst raises Nvidia price target",date:"2026-12-19T18:00:00Z"}),
   row({label:"Nvidia raises quarterly revenue guidance",date:"2026-12-19T12:00:00Z",url:"https://example.com/guidance"}),
  ]),now,"NVIDIA Corp");
  expect(result.items.map(x=>x.priority)).toEqual(["high","moderate"]);
 });
 it("groups same-day matching numeric events and retains links",()=>{
  const result=combineCompanyNews("NVDA",a([item({headline:"Nvidia wins $2 billion supply contract",symbols:["NVDA"]})]),f([
   row({label:"Nvidia secures $2 billion supply contract",url:"https://example.com/second",date:"2026-12-19T13:00:00Z"}),
   row({label:"Nvidia wins $3 billion supply contract",url:"https://example.com/third",date:"2026-12-19T14:00:00Z"}),
  ]),now,"NVIDIA Corp");
  expect(result.items).toHaveLength(2);
  expect(result.items.some(x=>x.relatedLinks?.length)).toBe(true);
 });
 it.each([
  "Nvidia reports quarterly results and raises guidance",
  "US imposes new export restrictions on Nvidia",
  "Analyst lowers Nvidia price target",
  "Nvidia wins $2 billion supply contract",
  "Nvidia unveils next-generation AI chip",
  "Nvidia announces job cuts",
  "Nvidia CEO fired",
 ])("includes plausible company catalysts: %s",headline=>expect(isCompanyCatalyst(headline,"NVDA","NVIDIA Corp")).toBe(true));
 it.each([
  "Three AI stocks to buy including Nvidia",
  "Nvidia stock rises 2% in afternoon trading",
  "Is Nvidia a buy?",
  "Nvidia earnings preview: what to expect",
  "AMD reports quarterly results while Nvidia shares edge higher",
  "AMD reports quarterly results, including Nvidia among competitors",
  "AMD wins a major contract",
  "Nvidia CEO speaks at conference",
  "Nvidia graphics card hands-on review",
 ])("excludes routine or unrelated headlines: %s",headline=>expect(isCompanyCatalyst(headline,"NVDA","NVIDIA Corp")).toBe(false));
 it("uses the listing name for a company absent from the alias map",()=>expect(isCompanyCatalyst("SoundHound reports quarterly results","SOUN","SoundHound AI Inc")).toBe(true));
 it("searches already fetched Alpaca rows beyond twelve newer routine headlines",()=>{
  const routine=Array.from({length:13},(_,i)=>item({id:String(i+2),headline:`SoundHound stock rises ${i}%`,publishedAt:"2026-12-19T16:00:00Z"}));
  const result=combineCompanyNews("SOUN",a([...routine,item()]),f([row({label:"SoundHound shares rise",url:"https://example.com/routine"})]),now,"SoundHound AI Inc");
  expect(result.items.map(x=>x.headline)).toEqual(["SoundHound reports results"]);
 });
 it("merges providers by link and equivalent headline, sorts newest first, and keeps review flags",()=>{
  const result=combineCompanyNews("SOUN",a([item(),item({id:"3",headline:"Other company",symbols:["AAPL"]}),item({id:"4",headline:"SoundHound wins supply contract",url:null,publishedAt:"2026-12-19T15:00:00Z"})]),f([row(),row({id:"5",label:"SOUNDHOUND WINS SUPPLY CONTRACT!",date:"2026-12-19T16:00:00Z",url:"https://example.com/new"}),row({id:"6",label:"SoundHound CFO resigns",date:"2026-12-18T10:00:00Z",url:"https://example.com/old"})]),now,"SoundHound AI Inc");
  expect(result.items.map(x=>x.headline)).toEqual(["SOUNDHOUND WINS SUPPLY CONTRACT!","SoundHound reports results","SoundHound CFO resigns"]);
  expect(result.items[1]).toMatchObject({providers:["Finnhub","Alpaca"],review:true});
  expect(result.items[0].url).toBe("https://example.com/new");
 });
 it("ignores market-wide or invalid Finnhub rows and future timestamps",()=>{
  expect(combineCompanyNews("SOUN",null,{...f([row()]),category:"market-news"},now,"SoundHound AI Inc").items).toEqual([]);
  expect(combineCompanyNews("SOUN",a([item({publishedAt:"2026-12-20T00:00:00Z"})]),f([row({url:"javascript:alert(1)"})]),now,"SoundHound AI Inc").items).toEqual([]);
 });
 it("reports separate status and still renders successful provider",()=>{
  const first=combineCompanyNews("SOUN",a([],"unavailable"),f([row()],"partial"),now,"SoundHound AI Inc");
  expect(first).toMatchObject({alpaca:{status:"unavailable"},finnhub:{status:"partial"},items:[{providers:["Finnhub"]}]});
  const second=combineCompanyNews("SOUN",a([item()]),f([],"disabled"),now,"SoundHound AI Inc");
  expect(second).toMatchObject({alpaca:{status:"ok"},finnhub:{status:"disabled"},items:[{providers:["Alpaca"]}]});
  expect(combineCompanyNews("SOUN",a([]),f([],"empty"),now,"SoundHound AI Inc")).toMatchObject({items:[],alpaca:{status:"empty"},finnhub:{status:"empty"}});
 });
});

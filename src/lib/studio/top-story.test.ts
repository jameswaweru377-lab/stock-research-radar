import {describe,expect,it} from "vitest";
import {pickCombinedTopStory,pickTopStory} from "./top-story";
const now=new Date("2026-12-16T08:00:00Z");
const n=(o:object)=>({id:"1",headline:"h",summary:"",publishedAt:"2026-12-16T05:00:00Z",source:"wire",url:null,symbols:["AAA"],category:"earnings",material:true,...o}) as never;
describe("pickTopStory",()=>{
 it("prefers earnings, then the watchlist, then the newest",()=>{
  const t=pickTopStory([n({id:"a",symbols:["CCC"],category:"leadership"}),n({id:"b",symbols:["BBB"],headline:"BBB reports year results"}),n({id:"c",symbols:["AAA"],headline:"AAA reports year results"})],["AAA"],now);
  expect(t).toMatchObject({symbol:"AAA",label:"Earnings"});
 });
 it("ignores stale, non-material, roundup, market and unconfirmed items",()=>{
  expect(pickTopStory([n({publishedAt:"2026-12-14T05:00:00Z"}),n({material:false}),n({symbols:["A","B"]}),n({category:"market"}),n({unconfirmedSymbols:["AAA"]}),n({publishedAt:"2026-12-16T09:00:00Z"})],[],now)).toBeNull();
 });
});

import type {FinnhubEvidence} from "./finnhub-evidence";
const f=(headline:string,published:string,url="https://example.com/market"):FinnhubEvidence=>({category:"market-news",status:"ok",source:"Finnhub",sourceUrl:"https://finnhub.io/docs/api/market-news",asOf:published,retrievedAt:now.toISOString(),rows:[{id:"f",label:headline,date:published,fields:[{label:"Publisher",value:"Wire"}],url}]});
describe("combined story ranking",()=>{
 it("prioritizes current market-moving headlines and allows either provider to win",()=>{
  const a=n({headline:"AAA reports earnings",url:"https://example.com/a"});
  expect(pickCombinedTopStory([a],f("Fed cuts interest rates","2026-12-16T06:00:00Z"),["AAA"],now)).toMatchObject({story:null,marketStory:{provider:"Finnhub",older:false}});
  expect(pickCombinedTopStory([a],f("Market roundup","2026-12-16T06:00:00Z"),["AAA"],now)).toMatchObject({story:{symbol:"AAA"},marketStory:null});
 });
 it("skips ordinary current news and marks a qualifying older fallback",()=>{
  const a=n({headline:"AAA opens new office",material:false,category:"other",url:"https://example.com/a"});
  const older=f("Fed cuts rates","2026-12-14T08:00:00Z");
  expect(pickCombinedTopStory([a],older,[],now)).toMatchObject({story:null,marketStory:{provider:"Finnhub",older:true}});
  expect(pickCombinedTopStory([a],undefined,[],now)).toEqual({story:null,marketStory:null});
  expect(pickCombinedTopStory([],older,[],now)).toMatchObject({marketStory:{older:true,provider:"Finnhub"}});
 });
 it("does not display unconfirmed ticker associations, future dates, expired or invalid links",()=>{
  const a=n({headline:"AAA reports earnings",unconfirmedSymbols:["AAA"]});
  expect(pickCombinedTopStory([a],f("Old news","2026-12-08T08:00:00Z"),[],now)).toEqual({story:null,marketStory:null});
  expect(pickCombinedTopStory([],f("Tomorrow","2026-12-17T08:00:00Z"),[],now)).toEqual({story:null,marketStory:null});
  expect(pickCombinedTopStory([],f("Bad link","2026-12-16T06:00:00Z","javascript:alert(1)"),[],now)).toEqual({story:null,marketStory:null});
 });
});

describe("Today headline relevance",()=>{
 const recent="2026-12-16T07:00:00Z";
 const story=n({headline:"AAA raises full-year earnings guidance",url:"https://example.com/a"});
 it.each([
  "Yemen's Houthis threaten Saudi ports after Ras Isa operation - Reuters",
  "Nvidia opens new office",
  "JPMorgan Chase schedules fourth-quarter earnings call",
  "Best stocks to buy before the Fed meeting",
  "Fed could cut rates next year",
  "Stock market outlook for next week",
  "Nvidia earnings preview: analysts expect revenue to rise",
  "Company announces earnings release date",
 ])("rejects low-relevance or speculative headlines: %s",headline=>{
  expect(pickCombinedTopStory([],f(headline,recent),[],now)).toEqual({story:null,marketStory:null});
  expect(pickCombinedTopStory([story],f(headline,recent),["AAA"],now)).toMatchObject({story:{symbol:"AAA"},marketStory:null});
 });
 it.each([
  "Fed cuts interest rates",
  "US inflation falls to 2.1%",
  "Nvidia raises quarterly revenue guidance",
  "US imposes new tariffs on chip imports",
  "Nvidia wins $2 billion supply contract",
  "Oil prices surge after disruptions in the Red Sea",
  "Oil exports halted after port closure",
  "S&P 500 falls 2% as Treasury yields rise",
 ])("accepts a concrete event from Finnhub: %s",headline=>{
  expect(pickCombinedTopStory([],f(headline,recent),[],now)).toMatchObject({story:null,marketStory:{headline,provider:"Finnhub",older:false}});
 });
 it("prefers a concrete current event over an older event, and importance over recency within the current window",()=>{
  const recentMarket=f("S&P 500 falls 2%",recent);
  expect(pickCombinedTopStory([story],recentMarket,[],now)).toMatchObject({story:{symbol:"AAA"}});
  expect(pickCombinedTopStory([n({headline:"AAA reports earnings",publishedAt:"2026-12-14T08:00:00Z",url:"https://example.com/a"})],recentMarket,[],now)).toMatchObject({marketStory:{headline:"S&P 500 falls 2%",older:false}});
 });
 it("does not show a material article with no usable link or a routine Alpaca earnings notice",()=>{
  expect(pickCombinedTopStory([n({headline:"AAA reports earnings"}),n({headline:"AAA schedules earnings call",url:"https://example.com/a"})],undefined,[],now)).toEqual({story:null,marketStory:null});
 });
});

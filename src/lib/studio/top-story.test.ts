import {describe,expect,it} from "vitest";
import {isMarketCatalyst,pickCombinedTopStory,pickTopStory} from "./top-story";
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
  const a=n({headline:"NVDA reports earnings",symbols:["NVDA"],url:"https://example.com/a"});
  expect(pickCombinedTopStory([a],f("Fed cuts interest rates","2026-12-16T06:00:00Z"),["NVDA"],now)).toMatchObject({story:null,marketStory:{provider:"Finnhub",older:false}});
  expect(pickCombinedTopStory([a],f("Market roundup","2026-12-16T06:00:00Z"),["NVDA"],now)).toMatchObject({story:{symbol:"NVDA"},marketStory:null});
 });
 it("rejects routine current news and marks older eligible fallback",()=>{
  const a=n({headline:"AAA opens new office",material:false,category:"other",url:"https://example.com/a"});
  const older=f("Fed cuts rates","2026-12-14T08:00:00Z");
  expect(pickCombinedTopStory([a],older,[],now)).toMatchObject({story:null,marketStory:{provider:"Finnhub",older:true}});
  expect(pickCombinedTopStory([],older,[],now)).toMatchObject({marketStory:{older:true,provider:"Finnhub"}});
 });
 it("does not display unconfirmed ticker associations, future dates, expired or invalid links",()=>{
  const a=n({headline:"AAA reports earnings",unconfirmedSymbols:["AAA"]});
  expect(pickCombinedTopStory([a],f("Old news","2026-12-08T08:00:00Z"),[],now)).toEqual({story:null,marketStory:null});
  expect(pickCombinedTopStory([],f("Tomorrow","2026-12-17T08:00:00Z"),[],now)).toEqual({story:null,marketStory:null});
  expect(pickCombinedTopStory([],f("Bad link","2026-12-16T06:00:00Z","javascript:alert(1)"),[],now)).toEqual({story:null,marketStory:null});
 });
});

describe("news eligibility",()=>{
 it.each(["Lebanon hosts diplomatic meeting","US imposes sanctions on Lebanon","UK inflation rises","Fed rate decision preview","Market roundup","Three AI stocks to buy including Nvidia"])("rejects noise: %s",headline=>{
  expect(pickCombinedTopStory([],f(headline,"2026-12-16T06:00:00Z"),["NVDA"],now)).toEqual({story:null,marketStory:null});
 });
 it.each(["Fed cuts interest rates","US inflation falls","US imposes new AI chip export restrictions"])("allows concrete US catalysts: %s",headline=>expect(isMarketCatalyst(headline)).toBe(true));
 it("retains confirmed CEO departures from either provider",()=>{
  const a=n({headline:"Nvidia CEO fired",symbols:["NVDA"],category:"leadership",url:"https://example.com/ceo"});
  expect(pickCombinedTopStory([a],undefined,["NVDA"],now).story?.label).toBe("Leadership");
  expect(pickCombinedTopStory([],f("Nvidia CEO fired","2026-12-16T06:00:00Z"),["NVDA"],now).marketStory?.provider).toBe("Finnhub");
 });
 it("rejects a material but unrelated issuer and price chatter",()=>{
  expect(pickCombinedTopStory([n({headline:"AMD reports earnings",symbols:["AMD"]}),n({headline:"Nvidia stock rises 2%",symbols:["NVDA"],material:false})],undefined,["NVDA"],now)).toEqual({story:null,marketStory:null});
 });
});

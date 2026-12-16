import {describe,expect,it} from "vitest";
import {pickTopStory} from "./top-story";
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

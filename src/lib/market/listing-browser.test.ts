import {describe,it,expect} from "vitest";
import {pageMarketListings} from "./listing-browser";
const catalog=Array.from({length:75},(_,i)=>({symbol:"X"+String(i).padStart(2,"0"),name:"Example "+i,exchange:"Nasdaq",cik:String(i+1)}));
describe("browse all catalog listings",()=>{
 it("paginates all entries without limiting the searchable universe",()=>{
  expect(pageMarketListings(catalog,"",1)).toMatchObject({total:75,page:1,pages:3,rows:catalog.slice(0,30)});
  expect(pageMarketListings(catalog,"",3).rows).toEqual(catalog.slice(60));
  expect(pageMarketListings(catalog," X74 ",1)).toMatchObject({total:1,rows:[catalog[74]]});
 });
 it("clamps invalid pages and supports issuer searches",()=>{
  expect(pageMarketListings(catalog,"example 74",999)).toMatchObject({total:1,page:1});
  expect(pageMarketListings(catalog,"missing",NaN)).toMatchObject({total:0,page:1,pages:1,rows:[]});
 });
});

it("sorts the full result by completed-session volume before paginating",()=>{
 const session={date:"2026-12-04",close:14,change:2,volume:900,relativeVolume:1.2};
 const rows=pageMarketListings(catalog.map(row=>row.symbol==="X74"?{...row,session}:row),"",1).rows;
 expect(rows[0].symbol).toBe("X74");
 expect(rows[1].symbol).toBe("X00");
});

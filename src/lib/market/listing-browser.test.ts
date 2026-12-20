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

import {pageMarketListings as pageSorted,parseListingSort} from "./listing-browser";
it("sorts listings by any column, missing values last, both directions",()=>{
 const r=(symbol:string,change:number|null,volume=1)=>({symbol,name:symbol,exchange:"N",session:change===null?undefined:{date:"d",close:1,change,volume,relativeVolume:null}});
 const rows=[r("A",5),r("B",null),r("C",-3),r("D",12)];
 expect(pageSorted(rows,"",1,parseListingSort("change","desc")).rows.map(x=>x.symbol)).toEqual(["D","A","C","B"]);
 expect(pageSorted(rows,"",1,parseListingSort("change","asc")).rows.map(x=>x.symbol)).toEqual(["C","A","D","B"]);
 expect(parseListingSort("nope","asc")).toEqual({key:"volume",asc:false});
});

import {parseListingFilters} from "./listing-browser";
it("filters the whole catalog before pagination and excludes ETFs and unknown caps from filtered stock results",()=>{
 const entries=catalog.map((row,i)=>({...row,etf:i===72?true:i===73?undefined:false,sector:i>=70?"Technology":"Energy",marketCap:i===74?20e9:undefined}));
 expect(pageMarketListings(entries,"",1,undefined,parseListingFilters({kind:"etfs"})).rows.map(x=>x.symbol)).toEqual(["X72"]);
 expect(pageMarketListings(entries,"",1,undefined,parseListingFilters({kind:"stocks",sector:"Technology",cap:"large"})).rows.map(x=>x.symbol)).toEqual(["X74"]);
 expect(pageMarketListings(entries,"",1,undefined,parseListingFilters({kind:"stocks",sector:"Technology"})).rows.map(x=>x.symbol)).toEqual(["X70","X71","X73","X74"]);
});

import {clampRows,viewWindow} from "./listing-browser";
describe("rows that fit the screen",()=>{
  it("keeps 10..30 and falls back to 10",()=>{expect([clampRows(4),clampRows(17.9),clampRows(99),clampRows("x"),clampRows(undefined)]).toEqual([10,17,30,10,10]);});
  it("maps a page onto 30-row stored pages",()=>{
    expect(viewWindow(1,10)).toEqual({first:1,offset:0,spills:false});
    expect(viewWindow(2,15)).toEqual({first:1,offset:15,spills:false});
    expect(viewWindow(3,15)).toEqual({first:2,offset:0,spills:false});
    expect(viewWindow(2,20)).toEqual({first:1,offset:20,spills:true});
  });
});

it("puts the exact ticker first, then tickers starting with it, whatever the sort column",()=>{
 const r=(symbol:string,volume:number)=>({symbol,name:symbol+" Holdings",exchange:"N",session:{date:"d",close:1,change:0,volume,relativeVolume:null}});
 const rows=[r("TSMX",724170),r("SMX",132310),r("SMXT",34190),r("USMX",65)];
 expect(pageSorted(rows,"smx",1).rows.map(x=>x.symbol)).toEqual(["SMX","SMXT","TSMX","USMX"]);
 expect(pageSorted(rows,"SMX",1,parseListingSort("volume","asc")).rows.map(x=>x.symbol)).toEqual(["SMX","SMXT","USMX","TSMX"]);
 expect(pageSorted(rows,"",1).rows.map(x=>x.symbol)).toEqual(["TSMX","SMX","SMXT","USMX"]);
});

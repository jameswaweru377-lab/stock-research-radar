import { describe, expect, it } from "vitest";
import { normalizeAlpacaMovers } from "./alpaca-movers";

const now = new Date("2026-11-30T20:56:10.000Z");
const assets = [
  {symbol:"AAA",name:"Alpha Inc. Common Stock",exchange:"NASDAQ",status:"active",tradable:true,class:"us_equity"},
  {symbol:"BBB",name:"Beta Limited Class A Ordinary Shares",exchange:"NYSE",status:"active",tradable:true,class:"us_equity"},
  {symbol:"WARR",name:"Issuer Warrant",exchange:"NASDAQ",status:"active",tradable:true,class:"us_equity"},
  {symbol:"UNIT",name:"Acquisition Corp Units",exchange:"NASDAQ",status:"active",tradable:true,class:"us_equity"},
  {symbol:"RIGHT",name:"Issuer Rights",exchange:"NYSE",status:"active",tradable:true,class:"us_equity"},
  {symbol:"OTC",name:"OTC Issuer Common Stock",exchange:"OTC",status:"active",tradable:true,class:"us_equity"},
  {symbol:"HALT",name:"Halted Inc. Common Stock",exchange:"NASDAQ",status:"active",tradable:false,class:"us_equity"},
];
const payload = {
  market_type:"stocks", last_updated:"2026-11-30T20:56:00.157542798Z",
  gainers:[
    {symbol:"AAA",price:12.5,change:2.5,percent_change:25},
    {symbol:"WARR",price:1,change:0.9,percent_change:900},
    {symbol:"UNIT",price:0.2,change:0.1,percent_change:100},
    {symbol:"BBB",price:8,change:1,percent_change:14.2857},
    {symbol:"OTC",price:3,change:1,percent_change:50},
  ],
  losers:[{symbol:"BBB",price:8,change:-1,percent_change:-11.11},{symbol:"AAA",price:12.5,change:-2,percent_change:-13.33}],
};
describe("Alpaca live market movers normalization",()=>{
  it("uses active tradable US exchange listings, excludes warrants, units, rights and OTC listings, and ranks each side independently",()=>{
    const result=normalizeAlpacaMovers(payload,assets,now);
    expect(result).toMatchObject({status:"ok",feed:"SIP",session:"regular",sessionDate:"2026-11-30"});
    expect(result.gainers.map(row=>row.symbol)).toEqual(["AAA","BBB"]);
    expect(result.losers.map(row=>row.symbol)).toEqual(["AAA","BBB"]);
    expect(result.gainers[0]).toMatchObject({name:"Alpha Inc. Common Stock",exchange:"NASDAQ",price:12.5,percentChange:25});
  });
  it("withholds yesterday's ranking during today's open session",()=>{
    const stale={...payload,last_updated:"2026-11-27T20:56:00Z"};
    expect(normalizeAlpacaMovers(stale,assets,now)).toMatchObject({status:"unavailable",reason:expect.stringContaining("today's US trading session")});
  });
  it("withholds stale provider data during the regular session",()=>{
    const stale={...payload,last_updated:"2026-11-30T20:50:00Z"};
    expect(normalizeAlpacaMovers(stale,assets,now)).toMatchObject({status:"unavailable",reason:expect.stringContaining("more than three minutes old")});
  });
  it("does not return inactive, non-tradable or non-US listings",()=>{
    const noListings=normalizeAlpacaMovers({...payload,gainers:[{symbol:"HALT",price:5,change:2,percent_change:40}],losers:[]},assets,now);
    expect(noListings.status).toBe("unavailable");
  });
});

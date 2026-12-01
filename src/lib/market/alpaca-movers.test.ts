import { describe, expect, it } from "vitest";
import { normalizeAlpacaMovers } from "./alpaca-movers";

const now = new Date("2026-12-01T15:13:30.000Z");
const assets = [
  {symbol:"AAA",name:"Alpha Inc. Common Stock",exchange:"NASDAQ",status:"active",tradable:true,class:"us_equity"},
  {symbol:"BBB",name:"Beta Limited Class A Ordinary Shares",exchange:"NYSE",status:"active",tradable:true,class:"us_equity"},
  {symbol:"CRIS",name:"Curis, Inc. Common Stock",exchange:"NASDAQ",status:"active",tradable:true,class:"us_equity"},
  {symbol:"TRUG",name:"TruGolf Holdings, Inc. Class A Common Stock",exchange:"NASDAQ",status:"active",tradable:true,class:"us_equity"},
  {symbol:"JEM",name:"707 Cayman Holdings Limited Ordinary Shares",exchange:"NASDAQ",status:"active",tradable:true,class:"us_equity"},
  {symbol:"ETF1",name:"Example 2X Long Daily ETF",exchange:"BATS",status:"active",tradable:true,class:"us_equity"},
  {symbol:"WARR",name:"Issuer Warrant",exchange:"NASDAQ",status:"active",tradable:true,class:"us_equity"},
  {symbol:"UNIT",name:"Acquisition Corp Units",exchange:"NASDAQ",status:"active",tradable:true,class:"us_equity"},
  {symbol:"RIGHT",name:"Issuer Rights",exchange:"NYSE",status:"active",tradable:true,class:"us_equity"},
  {symbol:"OTC",name:"OTC Issuer Common Stock",exchange:"OTC",status:"active",tradable:true,class:"us_equity"},
  {symbol:"HALT",name:"Halted Inc. Common Stock",exchange:"NASDAQ",status:"active",tradable:false,class:"us_equity"},
];
const payload = {
  market_type:"stocks", last_updated:"2026-12-01T15:13:00.000Z",
  gainers:[
    {symbol:"CRIS",price:3.825,change:3.49,percent_change:1043.16},
    {symbol:"TRUG",price:2.4515,change:1.166,percent_change:90.78},
    {symbol:"JEM",price:5.6024,change:3.752,percent_change:202.83},
    {symbol:"ETF1",price:3,change:1,percent_change:50},
    {symbol:"WARR",price:1,change:.9,percent_change:900},
    {symbol:"UNIT",price:.2,change:.1,percent_change:100},
    {symbol:"BBB",price:8,change:1,percent_change:14.2857},
    {symbol:"OTC",price:3,change:1,percent_change:50},
  ],
  losers:[{symbol:"BBB",price:8,change:-1,percent_change:-11.11},{symbol:"AAA",price:12.5,change:-2,percent_change:-13.33}],
};
const trade=(p:number,t="2026-12-01T15:13:05.000Z")=>({latestTrade:{p,t}});
const snapshots={
  CRIS:trade(.3328,"2026-11-30T20:55:54.000Z"),
  TRUG:trade(2.49),
  JEM:trade(6.05),
  ETF1:trade(3),
  WARR:trade(1),
  UNIT:trade(.2),
  BBB:trade(8),
  AAA:trade(10),
  OTC:trade(3),
  HALT:trade(5),
};
describe("Alpaca live market movers normalization",()=>{
  it("uses fresh current-session trades, adjusted reference prices and excludes stale securities and ETFs",()=>{
    const result=normalizeAlpacaMovers(payload,assets,snapshots,now);
    expect(result).toMatchObject({status:"ok",feed:"IEX validated",session:"regular",sessionDate:"2026-12-01"});
    expect(result.gainers.map(row=>row.symbol)).toEqual(["JEM","TRUG","BBB"]);
    expect(result.gainers[0]).toMatchObject({name:"707 Cayman Holdings Limited Ordinary Shares",price:6.05});
    expect(result.gainers[0].percentChange).toBeCloseTo((6.05/(5.6024-3.752)-1)*100,5);
    expect(result.gainers[1].price).toBe(2.49);
  });
  it("withholds yesterday's ranking during today's open session",()=>{
    const stale={...payload,last_updated:"2026-11-30T20:56:00Z"};
    expect(normalizeAlpacaMovers(stale,assets,snapshots,now)).toMatchObject({status:"unavailable",reason:expect.stringContaining("expected US trading session")});
  });
  it("withholds stale provider data during the regular session",()=>{
    const stale={...payload,last_updated:"2026-12-01T15:00:00Z"};
    expect(normalizeAlpacaMovers(stale,assets,snapshots,now)).toMatchObject({status:"unavailable",reason:expect.stringContaining("more than three minutes old")});
  });
  it("rejects missing, stale and future-dated latest trades",()=>{
    const stale={...snapshots,TRUG:trade(2.49,"2026-11-30T20:00:00Z"),JEM:trade(6.05,"2026-12-01T15:20:00Z")};
    const result=normalizeAlpacaMovers(payload,assets,stale,now);
    expect(result.status).toBe("ok");
    expect(result.gainers.map(row=>row.symbol)).not.toContain("TRUG");
    expect(result.gainers.map(row=>row.symbol)).not.toContain("JEM");
    expect(result.gainers.map(row=>row.symbol)).not.toContain("CRIS");
  });
  it("does not return inactive, non-tradable or non-US listings",()=>{
    const noListings=normalizeAlpacaMovers({...payload,gainers:[{symbol:"HALT",price:5,change:2,percent_change:40}],losers:[]},assets,{HALT:trade(5)},now);
    expect(noListings.status).toBe("unavailable");
  });
});

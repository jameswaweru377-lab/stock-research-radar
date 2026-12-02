import { describe, expect, it, vi } from "vitest";
import { getAlpacaMarketMovers, normalizeIexMarketMovers } from "./alpaca-movers";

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
const snap = (price:number, previousClose:number, tradeAt="2026-12-01T15:13:05.000Z", volume=1000) => ({
  latestTrade:{p:price,t:tradeAt},
  dailyBar:{c:price,h:price,l:price,o:price,t:"2026-12-01T05:00:00.000Z",v:volume,vw:price},
  prevDailyBar:{c:previousClose,h:previousClose,l:previousClose,o:previousClose,t:"2026-11-30T05:00:00.000Z",v:2000},
});
const snapshots = {
  AAA:snap(10,12.5,"2026-12-01T15:13:05.000Z",1200),
  BBB:snap(8,7,"2026-12-01T15:13:05.000Z",2500),
  CRIS:snap(.3328,.33,"2026-11-30T20:55:54.000Z"),
  TRUG:snap(2.49,1.324),
  JEM:snap(6.05,2.298),
  ETF1:snap(3,2),
  WARR:snap(1,.1),
  UNIT:snap(.2,.1),
  RIGHT:snap(1,.5),
  OTC:snap(3,2),
  HALT:snap(5,2),
};

describe("IEX full-universe market movers normalization", () => {
  it("ranks only same-feed IEX trades against the IEX previous-session close", () => {
    const result = normalizeIexMarketMovers(assets, snapshots, now);
    expect(result).toMatchObject({
      status:"ok", feed:"IEX", session:"regular", sessionDate:"2026-12-01",
      coverage:{activeUsEquityAssets:11,eligibleCommonStocks:5,returnedSnapshots:5,freshTrades:4,staleOrInvalid:1,missingSnapshots:0,splitAdjustedStocks:0,corporateActionsVerified:true},
    });
    expect(result.gainers.map(row=>row.symbol)).toEqual(["JEM","TRUG","BBB"]);
    expect(result.losers.map(row=>row.symbol)).toEqual(["AAA"]);
    expect(result.gainers[0]).toMatchObject({name:"707 Cayman Holdings Limited Ordinary Shares",price:6.05,volume:1000,turnover:6050});
    expect(result.gainers[0].percentChange).toBeCloseTo((6.05/2.298-1)*100,5);
    expect(result.gainers[1].percentChange).toBeCloseTo((2.49/1.324-1)*100,5);
  });


  it("falls back to a fresh IEX minute bar when the latest IEX trade is stale", () => {
    const staleTrade = {
      ...snap(6.05,2.298,"2026-11-24T15:54:19.000Z"),
      minuteBar:{t:"2026-12-01T15:13:00.000Z",o:5.9,h:6.1,l:5.8,c:6.05,v:300,vw:5.98},
      latestQuote:{bp:6.04,ap:6.06},
    };
    const result = normalizeIexMarketMovers(assets,{...snapshots,JEM:staleTrade},now);
    const jem=result.gainers.find(row=>row.symbol==="JEM");
    expect(jem).toMatchObject({price:6.05,priceSource:"minute-bar"});
    expect(result.coverage.freshMinuteBars).toBe(1);
    expect(result.coverage.freshTrades).toBe(3);
    expect(result.momentumCandidates.find(row=>row.symbol==="JEM")).toMatchObject({
      sessionCumulativeVolume:1000,sessionCumulativeTypicalDollarVolume:6050,spreadBps:((6.06-6.04)/6.05)*10000,
    });
  });

  it("builds an internal high-activity candidate pool without exposing it as a ranked mover list", () => {
    const result=normalizeIexMarketMovers(assets,snapshots,now);
    expect(result.momentumCandidates.length).toBeGreaterThan(0);
    expect(result.momentumCandidates.some(row=>row.symbol==="JEM")).toBe(true);
    expect(result.gainers).toHaveLength(3);
    expect(result.losers).toHaveLength(1);
  });

  it("does not mix the SIP screener price or percentage with IEX trade data", () => {
    const result = normalizeIexMarketMovers(assets, snapshots, now);
    const jem = result.gainers.find(row=>row.symbol==="JEM");
    expect(jem?.price).toBe(6.05);
    expect(jem?.percentChange).toBeCloseTo((6.05/2.298-1)*100,5);
    expect(jem?.percentChange).not.toBeCloseTo(483.78,1);
  });

  it("rejects yesterday's last trade even when a quote might be current", () => {
    const stale = {...snapshots, JEM:snap(6.05,2.298,"2026-11-24T15:54:19.000Z")};
    const result = normalizeIexMarketMovers(assets, stale, now);
    expect(result.status).toBe("ok");
    expect(result.gainers.map(row=>row.symbol)).not.toContain("JEM");
    expect(result.coverage.staleOrInvalid).toBe(2);
  });

  it("adjusts the previous close for a verified reverse split before ranking", () => {
    const splitAsset = {symbol:"SPLT",name:"Split Example Inc. Common Stock",exchange:"NASDAQ",status:"active",tradable:true,class:"us_equity"};
    const splitSnapshots = {...snapshots,SPLT:snap(1.99,.2489)};
    const result = normalizeIexMarketMovers([...assets,splitAsset], splitSnapshots, now, {SPLT:5});
    const split = result.gainers.find(row=>row.symbol==="SPLT");
    expect(split?.splitAdjusted).toBe(true);
    expect(split?.percentChange).toBeCloseTo((1.99/(.2489*5)-1)*100,5);
    expect(split?.percentChange).toBeLessThan(100);
  });

  it("rejects a stale previous-session close instead of using an older reference price", () => {
    const stale = {...snapshots, JEM:{...snap(6.05,2.298),prevDailyBar:{c:1.89,h:1.89,l:1.89,o:1.89,t:"2026-11-27T05:00:00.000Z",v:2000}}};
    const result = normalizeIexMarketMovers(assets, stale, now);
    expect(result.gainers.map(row=>row.symbol)).not.toContain("JEM");
  });

  it("rejects missing daily bars, previous closes and malformed snapshots", () => {
    const invalid = {...snapshots, BBB:{latestTrade:{p:8,t:"2026-12-01T15:13:05Z"}}};
    const result = normalizeIexMarketMovers(assets, invalid, now);
    expect(result.gainers.map(row=>row.symbol)).not.toContain("BBB");
    expect(result.coverage.staleOrInvalid).toBe(2);
  });

  it("rejects non-common instruments, OTC listings and non-tradable assets", () => {
    const onlyExcluded = assets.filter(asset=>["ETF1","WARR","UNIT","RIGHT","OTC","HALT"].includes(asset.symbol));
    const result = normalizeIexMarketMovers(onlyExcluded, snapshots, now);
    expect(result.status).toBe("unavailable");
    expect(result.coverage.eligibleCommonStocks).toBe(0);
  });

  it("uses today's session after the closing bell and allows the last regular-session trade", () => {
    const afterClose = new Date("2026-12-01T22:00:00.000Z");
    const result = normalizeIexMarketMovers(assets, snapshots, afterClose);
    expect(result).toMatchObject({status:"ok",session:"last-completed",sessionDate:"2026-12-01"});
    expect(result.gainers.map(row=>row.symbol)).toContain("JEM");
  });

  it("uses the prior completed session before the next market open", () => {
    const premarket = new Date("2026-12-02T12:00:00.000Z");
    const result = normalizeIexMarketMovers(assets, snapshots, premarket);
    expect(result).toMatchObject({status:"ok",session:"last-completed",sessionDate:"2026-12-01"});
  });
});

describe("IEX universe snapshot acquisition", () => {
  const env = {ALPACA_API_KEY:"test-key",ALPACA_API_SECRET:"test-secret"};
  const makeAsset = (index:number) => ({
    symbol:"T"+String(index).padStart(3,"0"), name:"Test "+index+" Common Stock",
    exchange:"NASDAQ",status:"active",tradable:true,class:"us_equity",
  });
  const makeSnapshot = (index:number) => ({
    latestTrade:{p:10+index/100,t:"2026-12-01T15:13:05.000Z"},
    dailyBar:{c:10+index/100,h:10+index/100,l:10,o:10,t:"2026-12-01T05:00:00.000Z",v:1000+index},
    prevDailyBar:{c:10,h:10,l:10,o:10,t:"2026-11-30T05:00:00.000Z",v:2000},
  });

  it("scans the complete eligible universe in bounded 300-symbol batches", async () => {
    const rows = Array.from({length:301},(_,index)=>makeAsset(index));
    const fetcher = vi.fn(async (input:RequestInfo|URL) => {
      const url = new URL(String(input));
      if (url.hostname === "paper-api.alpaca.markets") return new Response(JSON.stringify(rows),{status:200});
      if (url.pathname === "/v1/corporate-actions") return new Response(JSON.stringify({corporate_actions:{forward_splits:[],reverse_splits:[]},next_page_token:null}),{status:200});
      const symbols = (url.searchParams.get("symbols")??"").split(",").filter(Boolean);
      const body = Object.fromEntries(symbols.map(symbol=>[symbol,makeSnapshot(Number(symbol.slice(1)))]));
      return new Response(JSON.stringify(body),{status:200});
    });
    const result = await getAlpacaMarketMovers(now,env,fetcher);
    expect(result.status).toBe("ok");
    expect(result.coverage.eligibleCommonStocks).toBe(301);
    expect(result.coverage.returnedSnapshots).toBe(301);
    expect(result.coverage.freshTrades).toBe(301);
    expect(fetcher).toHaveBeenCalledTimes(5);
  });

  it("applies the provider-reported reverse-split ratio from the corporate-action endpoint", async () => {
    const rows = [makeAsset(0)];
    const fetcher = vi.fn(async (input:RequestInfo|URL) => {
      const url = new URL(String(input));
      if (url.hostname === "paper-api.alpaca.markets") return new Response(JSON.stringify(rows),{status:200});
      if (url.pathname === "/v1/corporate-actions") return new Response(JSON.stringify({
        corporate_actions:{forward_splits:[],reverse_splits:[{symbol:"T000",ex_date:"2026-12-01",new_rate:1,old_rate:5}]},
        next_page_token:null,
      }),{status:200});
      const symbols = (url.searchParams.get("symbols")??"").split(",").filter(Boolean);
      return new Response(JSON.stringify(Object.fromEntries(symbols.map(symbol=>[symbol,makeSnapshot(Number(symbol.slice(1)))]))),{status:200});
    });
    const result = await getAlpacaMarketMovers(now,env,fetcher);
    expect(result.status).toBe("ok");
    expect(result.coverage.splitAdjustedStocks).toBe(1);
    expect(result.losers[0]).toMatchObject({symbol:"T000",splitAdjusted:true});
  });

  it("withholds the ranking if one universe batch fails instead of presenting a partial top ten", async () => {
    const rows = Array.from({length:301},(_,index)=>makeAsset(index));
    let snapshotCalls = 0;
    const fetcher = vi.fn(async (input:RequestInfo|URL) => {
      const url = new URL(String(input));
      if (url.hostname === "paper-api.alpaca.markets") return new Response(JSON.stringify(rows),{status:200});
      if (url.pathname === "/v1/corporate-actions") return new Response(JSON.stringify({corporate_actions:{forward_splits:[],reverse_splits:[]},next_page_token:null}),{status:200});
      snapshotCalls++;
      if (snapshotCalls === 2) return new Response("rate limited",{status:429});
      const symbols = (url.searchParams.get("symbols")??"").split(",").filter(Boolean);
      return new Response(JSON.stringify(Object.fromEntries(symbols.map(symbol=>[symbol,makeSnapshot(Number(symbol.slice(1)))]))),{status:200});
    });
    const result = await getAlpacaMarketMovers(now,env,fetcher);
    expect(result.status).toBe("unavailable");
    expect(result.reason).toContain("full IEX universe scan");
  });
});

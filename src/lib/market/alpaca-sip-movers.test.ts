import { describe, expect, it, vi } from "vitest";
import { getAlpacaMarketMovers, normalizeSipMarketMovers } from "./alpaca-movers";
const now = new Date("2026-12-03T14:40:00Z");
const env = {ALPACA_API_KEY:"fixture",ALPACA_API_SECRET:"fixture"};
const payload = {market_type:"stocks",last_updated:"2026-12-03T14:39:00.208153389Z",
  gainers:[{symbol:"PRENW",price:.0054,change:.0043,percent_change:390.91},{symbol:"QXL",price:6.35,change:4.35,percent_change:217.5}],
  losers:[{symbol:"TLYS",price:2.53,change:-1.61,percent_change:-38.89}]};
describe("consolidated SIP mover ranking",()=>{
  it("preserves exact provider ranks, native price, return, timestamp and unknown volume",()=>{
    const result=normalizeSipMarketMovers(payload,now);
    expect(result).toMatchObject({status:"ok",feed:"SIP",lastUpdated:"2026-12-03T14:39:00.208Z",sessionDate:"2026-12-03"});
    expect(result.gainers.map(m=>m.symbol)).toEqual(["PRENW","QXL"]);
    expect(result.gainers[1]).toMatchObject({price:6.35,percentChange:217.5,volume:null,turnover:null});
  });
  it("accepts fresh pre-market and after-hours consolidated rankings",()=>{
    const pre=normalizeSipMarketMovers({...payload,last_updated:"2026-12-07T13:10:00Z"},new Date("2026-12-07T13:15:00Z"));
    expect(pre).toMatchObject({status:"ok",session:"pre-market",sessionDate:"2026-12-07"});
    const after=normalizeSipMarketMovers({...payload,last_updated:"2026-12-03T21:55:00Z"},new Date("2026-12-03T22:00:00Z"));
    expect(after).toMatchObject({status:"ok",session:"after-hours",sessionDate:"2026-12-03"});
  });
  it("falls back to the last completed ranking when extended-hours data is stale",()=>{
    const pre=normalizeSipMarketMovers({...payload,last_updated:"2026-12-04T20:00:00Z"},new Date("2026-12-07T13:15:00Z"));
    expect(pre).toMatchObject({status:"ok",session:"last-completed",sessionDate:"2026-12-04"});
    const after=normalizeSipMarketMovers({...payload,last_updated:"2026-12-03T21:30:00Z"},new Date("2026-12-03T22:00:00Z"));
    expect(after).toMatchObject({status:"ok",session:"last-completed",sessionDate:"2026-12-03"});
  });
  it("rejects a stale or prior-session screener ranking during the regular session",()=>{
    for(const last_updated of ["2026-12-03T14:30:00Z","2026-12-02T20:59:00Z","2026-12-03T14:45:00Z"])
      expect(normalizeSipMarketMovers({...payload,last_updated},now).status).toBe("unavailable");
  });
  it("rejects malformed or duplicated rows instead of reporting incomplete ranks",()=>{
    for(const gainers of [[...payload.gainers,payload.gainers[0]], [{...payload.gainers[0],price:0}], [...payload.gainers].reverse()])
      expect(normalizeSipMarketMovers({...payload,gainers},now).status).toBe("unavailable");
  });
  it("requests the provider screener rather than a full IEX scan",async()=>{
    const fetcher=vi.fn(async(input:RequestInfo|URL)=>{
      const url=new URL(String(input));
      if(url.pathname==="/v1beta1/screener/stocks/movers"){
        expect(url.searchParams.get("top")).toBe("50");return Response.json(payload);
      }
      throw new Error("optional enrichment unavailable");
    });
    const result=await getAlpacaMarketMovers(now,env,fetcher);
    expect(result.status).toBe("ok");
    expect(result.gainers.map(m=>m.symbol)).toEqual(["PRENW","QXL"]);
    expect(result.coverage.corporateActionsVerified).toBe(false);
    expect(result.commonStocks?.status).toBe("unavailable");
    expect(result.commonStocks?.gainers).toEqual([]);
  });
  it("keeps the exact raw list and finds common stocks in provider order beyond the first ten",async()=>{
    const raw = Array.from({length:25},(_,i)=>({symbol:"S"+i,price:10,change:1,percent_change:100-i}));
    const assets = raw.map((m,i)=>({symbol:m.symbol,name:i<12?"Issuer Warrant":"Issuer Common Stock",exchange:"NYSE",status:"active",tradable:true,class:"us_equity"}));
    const f=vi.fn(async(input:RequestInfo|URL)=>{
      const u=new URL(String(input));
      if(u.pathname.includes("/screener/"))return Response.json({...payload,gainers:raw,losers:[]});
      if(u.pathname==="/v1/corporate-actions")return Response.json({corporate_actions:{forward_splits:[],reverse_splits:[]},next_page_token:null});
      return Response.json(assets);
    });
    const r=await getAlpacaMarketMovers(now,env,f);
    expect(r.status).toBe("ok");
    expect(r.gainers.map(m=>m.symbol)).toEqual(raw.map(m=>m.symbol));
    expect(r.commonStocks?.gainers.map(m=>m.symbol)).toEqual(raw.slice(12).map(m=>m.symbol));
    expect(r.commonStocks?.gainers[0]?.providerRank).toBe(13);
    expect(r.commonStocks?.gainerCandidates).toBe(25);
  });
  it("keeps Class A Shares in native SIP rank order and excludes class-labelled warrants and preferred shares",async()=>{
    const stocks=[
      ["WARR","Issuer Warrants for Class A Shares"],
      ["RETO","ReTo Eco-Solutions, Inc. Class A Shares"],
      ["PREF","Issuer Preferred Class B Shares"],
      ["CLSB","Example Holdings Class B Shares"],
      ["ADRR","Example Holdings American Depositary Receipts"],
      ["ADS","Example Holdings American Depositary Shares"],
      ["NYAM","Example Holdings Class A Common Stock"],
      ["QXL","Quantum X Labs Inc. Common Stock"],
    ];
    const gainers=stocks.map(([symbol],i)=>({symbol,price:10,change:1,percent_change:100-i}));
    const assets=stocks.map(([symbol,name])=>({symbol,name,exchange:symbol==="NYAM"?"NYSEAMERICAN":"NASDAQ",status:"active",tradable:true,class:"us_equity"}));
    const fetcher=vi.fn(async(input:RequestInfo|URL)=>{
      const url=new URL(String(input));
      if(url.pathname.includes("/screener/"))return Response.json({...payload,gainers,losers:[]});
      if(url.pathname==="/v1/corporate-actions")return Response.json({corporate_actions:{forward_splits:[],reverse_splits:[]},next_page_token:null});
      return Response.json(assets);
    });
    const result=await getAlpacaMarketMovers(now,env,fetcher);
    expect(result.status).toBe("ok");
    expect(result.gainers.map(m=>m.symbol)).toEqual(["WARR","RETO","PREF","CLSB","ADRR","ADS","NYAM","QXL"]);
    expect(result.commonStocks?.gainers.map(m=>m.symbol)).toEqual(["RETO","CLSB","ADRR","ADS","NYAM","QXL"]);
    expect(result.commonStocks?.gainers[0]).toMatchObject({symbol:"RETO",providerRank:2,price:10,percentChange:99,securityType:"common-stock"});
  });
  it("never relabels a blocked screener as market-wide IEX",async()=>{
    const result=await getAlpacaMarketMovers(now,env,vi.fn().mockResolvedValue(new Response(null,{status:403})));
    expect(result.status).toBe("unavailable");
    expect(result.feed).toBe("SIP");
  });

  it("keeps the just-completed Friday ranking after the overnight window closes",()=>{
    const result=normalizeSipMarketMovers({...payload,last_updated:"2026-12-04T21:00:00Z"},new Date("2026-12-05T01:00:00Z"));
    expect(result).toMatchObject({status:"ok",session:"last-completed",sessionDate:"2026-12-04"});
  });

});

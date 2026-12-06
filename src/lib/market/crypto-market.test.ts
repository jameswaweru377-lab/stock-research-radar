import {describe,expect,it} from "vitest";
import {normalizeCryptoChart,normalizeCryptoQuotes,aggregateQuoteBars,liveCryptoBars,normalizeCryptoSnapshots,validCryptoPair,validCryptoInterval,cryptoObservationStatus,cryptoChartHref,cryptoPairFromSlug,isFreshCryptoStreamObservation,selectLatestCryptoQuote} from "./crypto-market";
const now=Date.parse("2026-12-05T03:50:00Z");
const quote={bp:100,ap:102,t:"2026-12-05T03:49:45Z"};
const prior={c:100,t:"2026-12-04T00:00:00Z"};
describe("live crypto bid and ask selection",()=>{
 it("prefers a newer WebSocket quote over a slower REST snapshot",()=>{
  const snapshot={bid:100,ask:102,asOf:"2026-12-05T03:49:45.000Z"};
  expect(selectLatestCryptoQuote({t:"2026-12-05T03:49:46.250Z",bp:101,ap:103},snapshot)).toEqual({bid:101,ask:103,asOf:"2026-12-05T03:49:46.250Z",source:"stream"});
 });
 it("keeps a newer REST snapshot when the last WebSocket quote is older",()=>{
  const snapshot={bid:102,ask:104,asOf:"2026-12-05T03:49:46.500Z"};
  expect(selectLatestCryptoQuote({t:"2026-12-05T03:49:46.250Z",bp:101,ap:103},snapshot)).toEqual({bid:102,ask:104,asOf:snapshot.asOf,source:"snapshot"});
 });
 it("rejects crossed or malformed live quotes and preserves a valid snapshot",()=>{
  const snapshot={bid:100,ask:102,asOf:"2026-12-05T03:49:45.000Z"};
  expect(selectLatestCryptoQuote({t:"2026-12-05T03:49:46.250Z",bp:105,ap:103},snapshot)).toEqual({bid:100,ask:102,asOf:snapshot.asOf,source:"snapshot"});
  expect(selectLatestCryptoQuote(null,null)).toBeNull();
 });
});

describe("crypto market data on a Saturday",()=>{
 it("builds stable chart paths and rejects unlisted or malformed crypto symbols",()=>{
  expect(cryptoChartHref("BTC/USD")).toBe("/chart/crypto/BTC-USD");
  expect(cryptoPairFromSlug("eth-usd")).toBe("ETH/USD");
  expect(cryptoPairFromSlug("DOGE-USD")).toBeNull();
  expect(cryptoPairFromSlug("BTC/USD")).toBeNull();
  expect(cryptoPairFromSlug("BTC-USD/../ETH-USD")).toBeNull();
 });
 it("normalizes fractional trades and fresh midpoints without stock-session rules",()=>{
  const [q]=normalizeCryptoSnapshots({snapshots:{"BTC/USD":{latestQuote:quote,prevDailyBar:prior,latestTrade:{p:99,s:.00012,t:"2026-12-05T03:49:20Z"}}}},now);
  expect(q).toMatchObject({symbol:"BTC/USD",midpoint:101,status:"current",previousClose:100,trade:{price:99,size:.00012}});
  expect(q.changePercent).toBeCloseTo(1);
 });
 it("does not compute a fresh return from stale quotes, future timestamps or wrong UTC day",()=>{
  const [stale]=normalizeCryptoSnapshots({snapshots:{"BTC/USD":{latestQuote:{...quote,t:"2026-12-05T03:47:00Z"},prevDailyBar:prior}}},now);
  expect(stale.status).toBe("stale");expect(stale.changePercent).toBeNull();
  const [wrong]=normalizeCryptoSnapshots({snapshots:{"BTC/USD":{latestQuote:quote,prevDailyBar:{...prior,t:"2026-12-03T00:00:00Z"}}}},now);
  expect(wrong.previousClose).toBeNull();expect(wrong.changePercent).toBeNull();
  expect(normalizeCryptoSnapshots({snapshots:{"BTC/USD":{latestQuote:{...quote,t:"2026-12-05T03:51:00Z"}}}},now)).toEqual([]);
  expect(cryptoObservationStatus("2026-12-05T03:48:00Z",now)).toBe("current");
 });
 it("rejects crossed or invalid quotes and excludes unapproved symbols",()=>{
  expect(normalizeCryptoSnapshots({snapshots:{"BTC/USD":{latestQuote:{...quote,bp:103}},"ETH/USD":{latestQuote:{...quote,ap:0}},"INJECT/USD":{latestQuote:quote}}},now)).toEqual([]);
  expect(validCryptoPair("BTC/USD")).toBe(true);expect(validCryptoPair("BTC/USD,ETH/USD")).toBe(false);expect(validCryptoInterval("1s")).toBe(true);expect(validCryptoInterval("0m")).toBe(false);
 });
 it("aggregates fractional crypto transactions into real second bars without filling gaps",()=>{
  const r=normalizeCryptoChart({trades:{"BTC/USD":[{t:"2026-12-05T03:49:02.500Z",p:105,s:.2},{t:"2026-12-05T03:49:00.500Z",p:101,s:.0002},{t:"2026-12-05T03:49:00.100Z",p:100,s:.0001},{t:"2026-12-05T03:51:00Z",p:100,s:1}]},next_page_token:"bounded"},"BTC/USD","1s",now);
  expect(r.bars).toHaveLength(2);expect(r.bars[0]).toMatchObject({open:100,high:101,low:100,close:101,timestamp:"2026-12-05T03:49:00.000Z"});
  expect(r.bars[0].volume).toBeCloseTo(.0003);expect(r.bounded).toBe(true);
 });
 it("normalizes historical quote updates and creates fuller second-level midpoint candles",()=>{
  const response={quotes:{"BTC/USD":[
   {t:"2026-12-05T03:49:00.100Z",bp:99,ap:101},
   {t:"2026-12-05T03:49:00.500Z",bp:100,ap:102},
   {t:"2026-12-05T03:49:01.100Z",bp:101,ap:103},
   {t:"2026-12-05T03:49:02.100Z",bp:103,ap:105},
   {t:"2026-12-05T03:51:00.000Z",bp:200,ap:202},
   {t:"2026-12-05T03:49:03.100Z",bp:105,ap:103}
  ]}};
  const normalized=normalizeCryptoQuotes(response,"BTC/USD","1s",now);
  expect(normalized.quotes).toHaveLength(4);
  const bars=aggregateQuoteBars(normalized.quotes,[
   {t:"2026-12-05T03:49:00.200Z",p:100,s:.2},
   {t:"2026-12-05T03:49:01.200Z",p:102,s:.3}
  ],"1s",now);
  expect(bars).toHaveLength(3);
  expect(bars[0]).toMatchObject({open:100,high:101,low:100,close:101,volume:.2,quoteUpdates:2});
  expect(bars[1]).toMatchObject({open:102,high:102,low:102,close:102,volume:.3,quoteUpdates:1});
  expect(bars[2]).toMatchObject({open:104,high:104,low:104,close:104,volume:0,quoteUpdates:1});
 });
 it("aggregates 5-second and 15-second quote candles from observed midpoint updates",()=>{
  const quotes=[
   {t:"2026-12-05T03:49:00.100Z",bp:99,ap:101},
   {t:"2026-12-05T03:49:01.100Z",bp:100,ap:102},
   {t:"2026-12-05T03:49:05.100Z",bp:102,ap:104},
   {t:"2026-12-05T03:49:10.100Z",bp:101,ap:103}
  ];
  const five=aggregateQuoteBars(quotes,[],"5s",now);
  expect(five).toHaveLength(3);
  expect(five[0]).toMatchObject({open:100,high:101,low:100,close:101,quoteUpdates:2});
  const fifteen=aggregateQuoteBars(quotes,[],"15s",now);
  expect(fifteen).toHaveLength(1);
  expect(fifteen[0]).toMatchObject({open:100,high:103,low:100,close:102,quoteUpdates:4});
 });
 it("uses quote midpoint OHLC for second charts and retains real trade volume",()=>{
  const quotes=[
   {t:"2026-12-05T03:49:00.100Z",bp:99,ap:101},
   {t:"2026-12-05T03:49:00.500Z",bp:100,ap:102},
   {t:"2026-12-05T03:49:01.100Z",bp:101,ap:103}
  ];
  const trades=[{t:"2026-12-05T03:49:00.200Z",p:100.5,s:.01}];
  const result=liveCryptoBars("1s",[],trades,[],now,0,quotes,[]);
  expect(result).toHaveLength(2);
  expect(result[0]).toMatchObject({open:100,high:101,low:100,close:101,volume:.01,quoteUpdates:2});
  expect(liveCryptoBars("1T",[],trades,[],now,0,quotes,[])[0]).toMatchObject({open:100.5,close:100.5,volume:.01});
 });
 it("keeps zero-trade quote-derived provider bars, fractional volume, and removes invalid or duplicate bars",()=>{
  const b={t:"2026-12-05T03:49:00Z",o:10,h:11,l:9,c:10.5,v:0};
  const r=normalizeCryptoChart({bars:{"BTC/USD":[b,b,{...b,t:"2026-12-05T03:48:00Z",v:.003},{...b,t:"2026-12-05T03:51:00Z"},{...b,t:"2026-12-05T03:47:00Z",h:1}]}},"BTC/USD","1m",now);
  expect(r.bars.map(b=>b.volume)).toEqual([.003,0]);
 });
});

describe("live crypto candles",()=>{
 it("requires a non-future timestamp within the applicable stream freshness window",()=>{
  expect(isFreshCryptoStreamObservation(null,now)).toBe(false);
  expect(isFreshCryptoStreamObservation(now+1,now)).toBe(false);
  expect(isFreshCryptoStreamObservation(now-30_001,now)).toBe(false);
  expect(isFreshCryptoStreamObservation(now-30_000,now)).toBe(true);
  expect(isFreshCryptoStreamObservation(now-6_000,now,5_000)).toBe(false);
 });
 it.each([["2s",8],["10s",0]] as const)("groups out-of-order trades into observed %s windows",(interval,startSecond)=>{
  const observations=[
   {t:"2026-12-05T03:49:09.700Z",p:103,s:.2},
   {t:"2026-12-05T03:49:08.200Z",p:100,s:.3},
   {t:"2026-12-05T03:49:42.100Z",p:98,s:.4},
  ];
  const result=normalizeCryptoChart({trades:{"BTC/USD":observations}},"BTC/USD",interval,now);
  expect(result.bars).toHaveLength(2);
  expect(result.bars[0]).toMatchObject({
   timestamp:"2026-12-05T03:49:0"+startSecond+".000Z",
   open:100, high:103, low:100, close:103, volume:.5,
  });
 });
 it("extends second candles with actual streamed trades without double counting history",async()=>{
  const {liveCryptoBars}=await import("./crypto-market");
  const history=[{t:"2026-12-05T03:49:59.100Z",p:100,s:.2}];
  const trades=[...history,{t:"2026-12-05T03:49:59.500Z",p:103,s:.3},{t:"2026-12-05T03:50:01.100Z",p:101,s:.1}];
  expect(liveCryptoBars("1s",[],history,trades,now+2000)).toEqual([
   {timestamp:"2026-12-05T03:49:59.000Z",open:100,high:103,low:100,close:103,volume:.5},
   {timestamp:"2026-12-05T03:50:01.000Z",open:101,high:101,low:101,close:101,volume:.1}
  ]);
 });
 it("extends minute candles during the minute and ignores trades already in provider history",async()=>{
  const {liveCryptoBars}=await import("./crypto-market");
  const base=[{timestamp:"2026-12-05T03:49:00.000Z",open:100,high:102,low:99,close:101,volume:.5}];
  const live=[{t:"2026-12-05T03:49:45Z",p:101,s:.1},{t:"2026-12-05T03:50:00.100Z",p:103,s:.2},{t:"2026-12-05T03:50:01.100Z",p:98,s:.3}];
  expect(liveCryptoBars("1m",base,[],live,now+2000,now)).toEqual([...base,
   {timestamp:"2026-12-05T03:50:00.000Z",open:103,high:103,low:98,close:98,volume:.5,vwap:100}
  ]);
 });
 it("does not double-count a trade already covered by a partial longer bar",async()=>{
  const {liveCryptoBars}=await import("./crypto-market");
  const base=[{timestamp:"2026-12-05T03:45:00.000Z",open:100,high:102,low:99,close:101,volume:.5}];
  const trades=[{t:"2026-12-05T03:49:45Z",p:101,s:.1},{t:"2026-12-05T03:49:59.500Z",p:105,s:.2}];
  expect(liveCryptoBars("15m",[{...base[0],timestamp:"2026-12-05T03:45:00.000Z"}],[],trades,now,now-1000)[0]).toMatchObject({open:100,high:105,low:99,close:105,volume:.7});
 });
});

it("supports bounded longer crypto range histories with provider-aligned closed periods",async()=>{
 const {cryptoChartWindow,cryptoTimeframe,completedCryptoBoundary,cryptoBarLimit}=await import("./crypto-market");
 const clock=Date.parse("2026-12-06T13:30:00Z");
 expect(validCryptoInterval("1w")).toBe(true);
 expect(cryptoTimeframe("1mo")).toBe("1Month");
 expect(cryptoTimeframe("4h")).toBe("4Hour");
 expect(cryptoBarLimit("1d")).toBe(400);
 expect(Date.parse(cryptoChartWindow("1w",clock).start)).toBeLessThan(Date.parse("2021-12-06"));
 expect(completedCryptoBoundary("1mo",clock)).toBe(Date.parse("2026-11-30T23:59:59.999Z"));
});

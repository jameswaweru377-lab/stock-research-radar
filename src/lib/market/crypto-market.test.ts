import {describe,expect,it} from "vitest";
import {normalizeCryptoChart,normalizeCryptoSnapshots,validCryptoPair,validCryptoInterval,cryptoObservationStatus,cryptoChartHref,cryptoPairFromSlug} from "./crypto-market";
const now=Date.parse("2026-12-05T03:50:00Z");
const quote={bp:100,ap:102,t:"2026-12-05T03:49:45Z"};
const prior={c:100,t:"2026-12-04T00:00:00Z"};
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
 it("keeps zero-trade quote-derived provider bars, fractional volume, and removes invalid or duplicate bars",()=>{
  const b={t:"2026-12-05T03:49:00Z",o:10,h:11,l:9,c:10.5,v:0};
  const r=normalizeCryptoChart({bars:{"BTC/USD":[b,b,{...b,t:"2026-12-05T03:48:00Z",v:.003},{...b,t:"2026-12-05T03:51:00Z"},{...b,t:"2026-12-05T03:47:00Z",h:1}]}},"BTC/USD","1m",now);
  expect(r.bars.map(b=>b.volume)).toEqual([.003,0]);
 });
});


import {describe,it,expect} from "vitest";
import {aggregateTrades,rangeTradeBars,parseBars,twoDayBars,validInterval} from "./chart-intervals";
describe("verified chart intervals",()=>{
 const trades=[{t:"2026-12-04T15:00:01.000Z",p:10,s:2},{t:"2026-12-04T15:00:02.000Z",p:12,s:3},{t:"2026-12-04T15:00:11.000Z",p:9,s:4}];
 it("forms actual seconds candles without filling gaps",()=>{expect(aggregateTrades(trades,"10s")).toEqual([{timestamp:"2026-12-04T15:00:00.000Z",open:10,high:12,low:10,close:12,volume:5},{timestamp:"2026-12-04T15:00:10.000Z",open:9,high:9,low:9,close:9,volume:4}]);});
 it("keeps individual observed ticks and groups ten prints",()=>{expect(aggregateTrades(trades,"1T")).toHaveLength(3);expect(aggregateTrades(trades,"10T")[0].volume).toBe(9);});
 it("supports two-second candles using observed trades only",()=>{expect(aggregateTrades(trades,"2s")).toEqual([{timestamp:"2026-12-04T15:00:00.000Z",open:10,high:10,low:10,close:10,volume:2},{timestamp:"2026-12-04T15:00:02.000Z",open:12,high:12,low:12,close:12,volume:3},{timestamp:"2026-12-04T15:00:10.000Z",open:9,high:9,low:9,close:9,volume:4}]);});
 it("uses observed price ranges, not invented gap trades",()=>{expect(rangeTradeBars(trades,"100R")).toEqual([{timestamp:trades[0].t,open:10,high:12,low:10,close:12,volume:5},{timestamp:trades[2].t,open:9,high:9,low:9,close:9,volume:4}]);});
 it("rejects unsupported intervals and invalid bars",()=>{expect(validInterval("0s")).toBe(false);expect(parseBars([{t:"bad",o:1,h:2,l:1,c:2,v:1}])).toEqual([]);});
 it("combines two observed daily bars",()=>{const bars=aggregateTrades(trades,"10s");expect(twoDayBars(bars)[0]).toMatchObject({open:10,high:12,low:9,close:9,volume:9});});
});

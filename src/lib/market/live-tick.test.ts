import {describe,expect,it} from "vitest";
import {withLiveTick} from "./live-tick";
const bar=(t:string,o:number,h:number,l:number,c:number)=>({timestamp:t,open:o,high:h,low:l,close:c,volume:100});
const now=Date.parse("2026-12-15T20:05:30Z");
describe("withLiveTick",()=>{
 it("updates the current candle",()=>{
  const out=withLiveTick([bar("2026-12-15T20:05:00Z",8,8.1,7.9,8)],8.3,"2026-12-15T20:05:20Z",1,now);
  expect(out.at(-1)).toMatchObject({high:8.3,low:7.9,close:8.3,open:8});
 });
 it("opens a new candle when the minute moved on",()=>{
  const out=withLiveTick([bar("2026-12-15T20:04:00Z",8,8.1,7.9,8)],7.8,"2026-12-15T20:05:20Z",1,now);
  expect(out).toHaveLength(2);expect(out[1]).toMatchObject({timestamp:"2026-12-15T20:05:00.000Z",open:8,low:7.8,close:7.8});
 });
 it("ignores a stale price",()=>{
  const bars=[bar("2026-12-15T20:04:00Z",8,8.1,7.9,8)];
  expect(withLiveTick(bars,9,"2026-12-15T19:00:00Z",1,now)).toEqual(bars);
 });
 it("ignores a price older than the newest candle",()=>{
  const bars=[bar("2026-12-15T20:05:00Z",8,8.1,7.9,8)];
  expect(withLiveTick(bars,9,"2026-12-15T20:04:30Z",1,now)).toEqual(bars);
 });
});

import {describe,expect,it} from "vitest";
import {streamTradeDayMove,type OverviewDayMove} from "./overview-day-move";

const move:OverviewDayMove={session:"2026-12-22",delta:-5.44,percent:-3.85,previousClose:141.45,previousCloseAsOf:"2026-12-21T21:00:00Z",
 referenceLabel:"IEX prior close",description:"1-day return: IEX trade vs. the previous regular close from the same feed."};
const snapshotAt="2026-12-22T15:39:00Z";

describe("streamTradeDayMove",()=>{
 it("uses a newer IEX stream trade against the same previous close",()=>{
  const r=streamTradeDayMove(move,{p:137,t:"2026-12-22T15:39:02Z"},snapshotAt);
  expect(r?.price).toBe(137);
  expect(r?.at).toBe("2026-12-22T15:39:02Z");
  expect(r?.previousClose).toBe(141.45);
  expect(r?.delta).toBeCloseTo(-4.45,10);
  expect(r?.percent).toBeCloseTo((137/141.45-1)*100,10);
 });
 it("keeps the snapshot when the trade is not newer",()=>{
  expect(streamTradeDayMove(move,{p:137,t:snapshotAt},snapshotAt)).toBeNull();
  expect(streamTradeDayMove(move,{p:137,t:"2026-12-22T15:38:00Z"},snapshotAt)).toBeNull();
 });
 it("keeps the snapshot for another feed, another session, a missing move or a bad price",()=>{
  expect(streamTradeDayMove({...move,referenceLabel:"Delayed SIP prior close"},{p:137,t:"2026-12-22T15:40:00Z"},snapshotAt)).toBeNull();
  expect(streamTradeDayMove(move,{p:137,t:"2026-12-23T15:40:00Z"},snapshotAt)).toBeNull();
  expect(streamTradeDayMove(null,{p:137,t:"2026-12-22T15:40:00Z"},snapshotAt)).toBeNull();
  expect(streamTradeDayMove(move,null,snapshotAt)).toBeNull();
  expect(streamTradeDayMove(move,{p:0,t:"2026-12-22T15:40:00Z"},snapshotAt)).toBeNull();
  expect(streamTradeDayMove(move,{p:Number.NaN,t:"2026-12-22T15:40:00Z"},snapshotAt)).toBeNull();
 });
});

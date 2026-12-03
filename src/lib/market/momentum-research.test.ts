import {describe,it,expect} from "vitest";
import {collectResearchSnapshot,validResearchSummary} from "./momentum-research";
import type {MomentumBar} from "./momentum-engine";
const start=Date.parse("2026-12-03T14:30:00Z");
const at=(i:number)=>new Date(start+i*60000).toISOString();
const bars:MomentumBar[]=Array.from({length:24},(_,i)=>({timestamp:at(i),open:10+i*.002-.02,high:10+i*.002+.03,low:10+i*.002-.03,close:10+i*.002,volume:100}));
bars[23]={timestamp:at(23),open:10.025,high:10.25,low:10.02,close:10.23,volume:300};
describe("prospective research snapshots",()=>{
 it("records fresh actual closed setups, confirmation gates, and ignores future bars",()=>{
  const now=start+24*60000,one=collectResearchSnapshot("TEST",bars,[],at(0),now);
  expect(one?.evidence).toContainEqual(expect.objectContaining({rule:"volume-breakout",direction:"bullish",gates:expect.arrayContaining(["volume"])}));
  expect(collectResearchSnapshot("TEST",[...bars,{...bars[23],timestamp:at(24),close:50,high:50}],[],at(0),now)).toEqual(one);
  expect(collectResearchSnapshot("TEST",bars,[],at(0),now+180001)).toBeNull();
 });
 it("does not accept inconsistent outcome counts",()=>{
  const row={rule:"volume-breakout",direction:"bullish",observed:3,measured:1,matched:1,afterCostMatched:0,pending:1,missing:1};
  expect(validResearchSummary([row])).toBe(true);
  expect(validResearchSummary([{...row,observed:4}])).toBe(false);
  expect(validResearchSummary([{...row,afterCostMatched:2}])).toBe(false);
 });
});

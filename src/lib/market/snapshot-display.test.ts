import { describe, expect, it } from "vitest";
import { marketSnapshotEvidence } from "./snapshot-display";
const base={symbol:"AAPL",price:100,asOf:"2026-11-30T15:09:00Z",marketEvidence:{source:"Alpaca IEX snapshot",feed:"IEX",currency:"USD",adjustmentMethod:"raw",retrievedAt:"2026-11-30T15:10:00Z",latestTrade:{price:100,size:20,asOf:"2026-11-30T15:09:00Z",session:"regular",status:"current"},latestQuote:null,minuteBar:null,dailyBar:null,previousDailyBar:null}};
describe("market snapshot display evidence",()=>{
  it("keeps observed session and raw snapshot provenance separate from completed returns",()=>{
    expect(marketSnapshotEvidence(base,"AAPL")).toMatchObject({feed:"IEX",adjustmentMethod:"raw",latestTrade:{session:"regular",price:100}});
  });
  it("rejects mismatched symbols, feed, future observations and invalid shapes",()=>{
    expect(marketSnapshotEvidence(base,"MSFT")).toBeNull();
    expect(marketSnapshotEvidence({...base,marketEvidence:{...base.marketEvidence,feed:"SIP"}},"AAPL")).toBeNull();
    expect(marketSnapshotEvidence({...base,marketEvidence:{...base.marketEvidence,latestTrade:{...base.marketEvidence.latestTrade,asOf:"2026-12-01T15:00:00Z"}}},"AAPL")).toBeNull();
    expect(marketSnapshotEvidence({...base,marketEvidence:{...base.marketEvidence,minuteBar:{open:1}}},"AAPL")).toBeNull();
  });
});

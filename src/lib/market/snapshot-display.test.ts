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

it("accepts delayed SIP evidence outside regular hours",()=>{
 const delayed={...base,marketEvidence:{...base.marketEvidence,source:"Alpaca consolidated delayed SIP snapshot",feed:"delayed_sip",latestTrade:{...base.marketEvidence.latestTrade,session:"after-hours",asOf:"2026-11-30T21:09:00Z"},retrievedAt:"2026-11-30T21:10:00Z"},asOf:"2026-11-30T21:09:00Z"};
 expect(marketSnapshotEvidence(delayed,"AAPL")).toMatchObject({feed:"delayed_sip",latestTrade:{session:"after-hours"}});
});
it("validates an overnight indicative midpoint against the current bid and ask, not the delayed trade",()=>{
 const overnight={symbol:"NVDA",price:100,asOf:"2026-12-07T01:29:00Z",priceKind:"indicative-midpoint",marketEvidence:{
  source:"Alpaca overnight indicative snapshot",feed:"overnight",currency:"USD",adjustmentMethod:"raw",retrievedAt:"2026-12-07T01:30:00Z",
  latestTrade:{price:99.5,size:20,asOf:"2026-12-07T01:10:00Z",session:"overnight",status:"current"},
  latestQuote:{bid:99.9,ask:100.1,bidSize:3,askSize:4,sizeUnit:"shares",spread:.2,spreadPercent:.2,asOf:"2026-12-07T01:29:00Z",session:"overnight",status:"current"},
  minuteBar:null,dailyBar:null,previousDailyBar:null
 }};
 expect(marketSnapshotEvidence(overnight,"NVDA")).toMatchObject({feed:"overnight"});
 expect(marketSnapshotEvidence({...overnight,price:101},"NVDA")).toBeNull();
});

import {expect,it} from "vitest";
import {splitAwareAnnualEps} from "./portfolio-value-basis";
import type {AlpacaCorporateActionResult,AlpacaCorporateAction} from "./market/alpaca-corporate-actions";
const session="2026-12-18",symbol="TEST";
const filing={eps:73.76,latestEnd:"2026-07-03",filed:"2026-08-17",sourceUrl:"https://www.sec.gov/fixture",splitHints:[{date:"2026-11-19",ratio:8}]};
const split:AlpacaCorporateAction={id:"event",type:"forward split",processDate:"2026-11-19",effectiveDate:"2026-11-20",effectiveDateKind:"ex-date",payableDate:null,relatedSymbol:null,newRate:8,oldRate:1,cashRateUsd:null};
const actions:AlpacaCorporateActionResult={status:"ok",symbol,source:"Alpaca corporate actions",start:"2026-01-01",end:session,retrievedAt:"2026-12-19T12:00:00Z",reason:"fixture",events:[split]};
it("expresses reported EPS in the traded session share units when the split is verified",()=>{
 const res=splitAwareAnnualEps(filing,symbol,session,actions);
 expect(res?.eps).toBe(9.22);
 expect(res?.adjustment?.factor).toBe(8);
 expect(92.01/(res?.eps??NaN)).toBeCloseTo(9.98,2);
});
it("does not guess when the data lacks coverage, a known split, or share-class continuity",()=>{
 for(const a of [{...actions,status:"partial" as const},{...actions,events:[],status:"empty" as const},{...actions,start:"2026-10-01"},{...actions,symbol:"OTHER"},{...actions,events:[{...split,relatedSymbol:"OTHER"}]},{...actions,events:[{...split,newRate:4}]},{...actions,events:[split,{...split,id:"other",newRate:4}]}]){
  expect(splitAwareAnnualEps(filing,symbol,session,a)).toBeNull();
 }
});
it("does not reapply a split in the ambiguous fiscal-close-to-filing window or one after the price session",()=>{
 expect(splitAwareAnnualEps({...filing,filed:"2026-11-25"},symbol,session,actions)).toBeNull();
 expect(splitAwareAnnualEps({...filing,latestEnd:"2026-11-28",filed:"2026-12-01",splitHints:[]},symbol,session,actions)?.eps).toBe(filing.eps);
 expect(splitAwareAnnualEps({...filing,splitHints:[]},symbol,"2026-11-18",actions)?.eps).toBe(filing.eps);
});

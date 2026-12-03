import {expect,it} from "vitest";
import {summarizeStageAgreement} from "./stage-reference-benchmark";
it("does not mistake absence of data or no-signal agreement for detection accuracy",()=>{
 const r=summarizeStageAgreement([
  {iex:"early-momentum",sip:"early-momentum"},{iex:null,sip:"early-momentum"},{iex:"unusual-activity",sip:"early-momentum"},{iex:"early-momentum",sip:"insufficient-data"},{iex:"overextended",sip:null},{iex:"insufficient-data",sip:"insufficient-data"}
 ]);
 expect(r).toMatchObject({total:6,paired:4,referenceAvailable:5,iexAvailable:5});
 expect(r.stages.find(s=>s.stage==="early-momentum")).toMatchObject({truePositive:1,falsePositive:1,falseNegative:1,missingIex:1,unverifiedIex:0,precision:.5,recallIncludingMissing:1/3});
 expect(r.stages.find(s=>s.stage==="overextended")).toMatchObject({unverifiedIex:1,precision:null});
});

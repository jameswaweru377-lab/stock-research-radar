import {describe, expect, it} from "vitest";
import {validateReversals} from "./reversal-validation";
const epoch=Date.parse("2026-12-01T15:00:00Z");
const at=(s:number)=>new Date(epoch+s*1000).toISOString();
const bars=(closes:number[])=>closes.map((close,i)=>({timestamp:at(i*60),close}));
const fixture=()=>({from:at(0),to:at(14*60),referenceBars:bars([100,100,100,100,101,102,103,102,101,100,100,100,100,100]),alerts:[] as {at:string;action:"CAUTION"|"SELL"|"STRONG SELL"|"RECOVERY WATCH"|"BUY"|"STRONG BUY"}[]});
describe("independent reversal validation",()=>{
  it("counts an unalerted consolidated rise and fall as a missed bearish event",()=>{
    const result=validateReversals(fixture());
    expect(result.bearish.referenceEvents).toBe(1);
    expect(result.bearish.detectedEvents).toBe(0);
    expect(result.bearish.missedEvents).toBe(1);
    expect(result.bearish.missedPivotAt).toEqual([at(420)]);
    expect(result.bearish.recallPct).toBe(0);
  });
  it("counts only one alert per independent event and reports repeats separately",()=>{
    const input=fixture();input.alerts=[{at:at(6*60+30),action:"CAUTION"},{at:at(7*60+30),action:"SELL"},{at:at(7*60+41),action:"STRONG SELL"}];
    const result=validateReversals(input);
    expect(result.bearish.detectedEvents).toBe(1);
    expect(result.bearish.duplicateAlerts).toBe(2);
    expect(result.bearish.precisionPct).toBe(100);
    expect(result.bearish.matches[0].leadSeconds).toBe(30);
  });
  it("does not credit an opposite direction alert and measures false alerts with full reference coverage",()=>{
    const input=fixture();input.alerts=[{at:at(7*60+30),action:"RECOVERY WATCH"}];
    const result=validateReversals(input);
    expect(result.bearish.missedEvents).toBe(1);
    expect(result.bullish.falseAlerts).toBe(1);
    expect(result.bullish.precisionPct).toBe(0);
  });
  it("reports insufficient reference data separately, never as a false alert or a missed event",()=>{
    const input=fixture();input.referenceBars=input.referenceBars.filter((_,i)=>i!==6);input.alerts=[{at:at(7*60+30),action:"SELL"}];
    const result=validateReversals(input);
    expect(result.bearish.referenceEvents).toBe(0);
    expect(result.bearish.unscoredAlerts).toBe(1);
    expect(result.bearish.falseAlerts).toBe(0);
    expect(result.bearish.recallPct).toBeNull();
    expect(result.bearish.precisionPct).toBeNull();
  });
  it("recognizes a bullish reversal from a preceding fall followed by a rise",()=>{
    const input=fixture();input.referenceBars=bars([104,104,104,104,103,102,101,102,103,104,104,104,104,104]);input.alerts=[{at:at(7*60+30),action:"BUY"}];
    const result=validateReversals(input);
    expect(result.bullish.referenceEvents).toBe(1);
    expect(result.bullish.detectedEvents).toBe(1);
    expect(result.bullish.matches[0].leadSeconds).toBe(-30);
  });
  it("assigns an overlapping boundary alert to the earliest still-unmatched event",()=>{
    const input={...fixture(),to:at(18*60),referenceBars:bars([100,100,100,101,102,104,102,101,100,105,103,102,101,100,100,100,100,100]),
      alerts:[{at:at(9*60),action:"SELL" as const},{at:at(10*60+30),action:"SELL" as const}]};
    expect(validateReversals(input).bearish.detectedEvents).toBe(2);
  });
  it("includes a price swing exactly on the 0.5 percent threshold",()=>{
    const input=fixture();input.referenceBars=bars([100,100,100,100,100.1,100.3,100.5,100.4,100.2,99.9975,100,100,100,100]);
    expect(validateReversals(input).bearish.referenceEvents).toBe(1);
  });
  it("does not treat a monotonic decline as a reversal",()=>{
    const input=fixture();input.referenceBars=bars(Array.from({length:14},(_,i)=>100-i));
    expect(validateReversals(input).bearish.referenceEvents).toBe(0);
  });
  it("rejects duplicate or invalid minute bars rather than silently selecting one",()=>{
    const input=fixture();input.referenceBars.push(input.referenceBars[3]);
    expect(()=>validateReversals(input)).toThrow();
  });
  it("does not score boundary alerts when their matching interval exceeds known reference coverage",()=>{
    const input=fixture();input.alerts=[{at:at(60),action:"SELL"}];
    const result=validateReversals(input);
    expect(result.bearish.unscoredAlerts).toBe(1);
    expect(result.bearish.precisionPct).toBeNull();
  });
});

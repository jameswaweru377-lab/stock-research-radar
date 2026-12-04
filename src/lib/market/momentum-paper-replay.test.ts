import {describe, expect, it} from "vitest";
import {replayPaperMomentum, type ReplayInput} from "./momentum-paper-replay";
import type {MomentumBar} from "./momentum-engine";

const start=Date.parse("2026-12-02T14:30:00Z");
const at=(s:number)=>new Date(start+s*1000).toISOString();
const bar=(m:number):MomentumBar=>({timestamp:at(m*60),open:10,high:10.03,low:9.97,close:10,volume:100});
const fixture=():ReplayInput=>{
  const bars=Array.from({length:6},(_,i)=>bar(i));
  bars[5]={timestamp:at(300),open:10,high:10.25,low:9.98,close:10.23,volume:300};
  const points=[[360,10.23],[362,10.23],[366,10.245],[368,10.25],[370,10.25],[374,10.19],[378,9.95],[380,9.94]];
  return {symbol:"FIXTURE",sessionDate:"2026-12-02",sessionStart:at(0),sessionEnd:at(23_400),
    from:at(360),to:at(382),bars,warmup:Array.from({length:40},(_,i)=>bar(i-200)),
    trades:points.map(([s,price])=>({at:at(s),price})),
    quotes:points.map(([s,price])=>({at:at(s),bid:price-.01,ask:price+.01})),
    slippageBps:5,barDelaySeconds:0};
};
describe("historical momentum replay",()=>{
  it("uses the actual seconds engine and later quote sides rather than same-signal fills",()=>{
    const r=replayPaperMomentum(fixture());
    expect(r.referenceEntries).toBe(1);
    expect(r.completed.length).toBe(1);
    const t=r.completed[0];
    expect(t.entrySignalAt).toBe(at(368));
    expect(t.entryAt).toBe(at(370));
    expect(t.exitSignalAt).toBe(at(378));
    expect(t.exitAt).toBe(at(380));
    expect(t.entryPrice).toBeCloseTo(10.26*1.0005);
    expect(t.exitPrice).toBeCloseTo(9.93*.9995);
    expect(t.netReturnPct).toBeLessThan(0);
    expect(r.evaluations).toBe(23);
    expect(Object.values(r.waitReasons).reduce((a,b)=>a+b,0)).toBe(r.actionSeconds.WAIT);
    expect(r.usableQuotePolls).toBeLessThanOrEqual(r.freshQuotePolls);
    expect(r.polls).toBe(12);
  });
  it("does not use subsequent trades, quotes, or candles before their observation time",()=>{
    const a=fixture();
    a.to=at(369);
    const r=replayPaperMomentum(a);
    const s=replayPaperMomentum({...a,trades:a.trades.filter(x=>Date.parse(x.at)<=Date.parse(a.to)),quotes:a.quotes.filter(x=>Date.parse(x.at)<=Date.parse(a.to)),bars:[...a.bars,{...bar(6),close:90,high:100}]});
    expect(r).toEqual(s);
    expect(r.completed).toEqual([]);
    expect(r.pendingEntries).toBe(1);
  });
  it("does not use a submillisecond future quote or count duplicate snapshots as new trades",()=>{
    const a=fixture();
    a.to=at(369);a.trades=a.trades.filter(x=>x.at!==at(368));
    a.trades.push({at:at(368).replace(".000Z",".000001Z"),price:10.25});
    const r=replayPaperMomentum(a);
    expect(r.referenceEntries).toBe(0);
    expect(r.completed.length).toBe(0);
  });
  it("leaves unfilled or open references out of realized performance",()=>{
    const a=fixture();
    a.to=at(390);a.quotes=a.quotes.filter(x=>Date.parse(x.at)<=Date.parse(at(368)));
    const r=replayPaperMomentum(a);
    expect(r.completed.length).toBe(0);
    expect(r.unfilledEntries).toBe(1);
    expect(r.meanNetReturnPct).toBeNull();
    const open=replayPaperMomentum({...fixture(),to:at(372)});
    expect(open.openPositions).toBe(1);
    expect(open.completed.length).toBe(0);
  });
  it("measures directional follow-through at a fixed horizon without giving the engine future data",()=>{
    const a=fixture();
    a.to=at(430);
    a.trades.push({at:at(428),price:10.35});
    a.quotes.push({at:at(428),bid:10.34,ask:10.36});
    const r=replayPaperMomentum(a);
    expect(r.signals[0].at).toBe(at(368));
    expect(r.signals[0].followThrough60sPct).toBeCloseTo((10.35/10.25-1)*100);
    expect(r.signals.find(x=>x.action==="STRONG SELL")?.followThrough60sPct).toBeNull();
    expect(replayPaperMomentum({...a,to:at(400)}).signals[0].followThrough60sPct).toBeNull();
  });
  it("reports measured and missing outcomes separately at both horizons",()=>{
    const a=fixture();a.to=at(670);
    a.trades.push({at:at(428),price:10.35},{at:at(668),price:10.20});
    a.quotes.push({at:at(428),bid:10.34,ask:10.36},{at:at(668),bid:10.19,ask:10.21});
    const r=replayPaperMomentum(a),buy=r.signals[0];
    expect(buy.followThrough300sPct).toBeCloseTo((10.20/10.25-1)*100);
    expect(r.directionalOutcomes[buy.action]["60s"].matched).toBe(1);
    expect(r.directionalOutcomes[buy.action]["300s"].opposite).toBe(1);
    expect(r.directionalOutcomes["experimental-reversal"]["60s"].accuracyPct).toBeNull();
  });
  it("measures early cautions separately from trades without simulating an entry",()=>{
    const a=fixture();a.to=at(432);
    const points=[[360,10.40],[366,10.37],[370,10.30],[430,10.10]];
    a.trades=points.map(([s,price])=>({at:at(s),price}));
    a.quotes=points.map(([s,price])=>({at:at(s),bid:price-.01,ask:price+.01}));
    const r=replayPaperMomentum(a);
    expect(r.warnings.length).toBe(1);
    expect(r.warnings[0].at).toBe(at(370));
    expect(r.warnings[0].followThrough60sPct).toBeCloseTo((1-10.10/10.30)*100);
    expect(r.directionalOutcomes["early-caution"]["60s"].matched).toBe(1);
    expect(r.referenceEntries).toBe(0);
    expect(r.directionalOutcomes["early-caution"]["60s"].afterAllowanceMatched).toBe(1);
    expect(r.directionalOutcomes["early-caution"]["60s"].meanAfterAllowancePct).toBeCloseTo((1-10.10/10.30)*100-(.02/10.30*10_000+10)/100);
  });
  it("measures recovery watches separately and does not model a buy",()=>{
    const a=fixture();a.to=at(432);a.bars=Array.from({length:6},(_,i)=>bar(i));
    const points=[[360,9.90],[366,10.05],[368,10.08],[428,10.12]];
    a.trades=points.map(([s,price])=>({at:at(s),price}));
    a.quotes=points.map(([s,price])=>({at:at(s),bid:price-.01,ask:price+.01}));
    const r=replayPaperMomentum(a);
    expect(r.recoveryWatches.length).toBe(1);
    expect(r.recoveryWatches[0].at).toBe(at(368));
    expect(r.directionalOutcomes["experimental-bullish-recovery"]["60s"].matched).toBe(1);
    expect(r.referenceEntries).toBe(0);
  });
  it("rejects invalid intervals, negative costs, and excessive sessions",()=>{
    expect(()=>replayPaperMomentum({...fixture(),from:at(-1)})).toThrow();
    expect(()=>replayPaperMomentum({...fixture(),slippageBps:-1})).toThrow();
    expect(()=>replayPaperMomentum({...fixture(),sessionEnd:at(99_999)})).toThrow();
  });
  it("does not execute from wide or invalid quotes; measures an unresolved exit honestly",()=>{
    const a=fixture();
    a.to=at(400);
    a.quotes=a.quotes.map(q=>q.at===at(380)?{...q,bid:8,ask:12}:q);
    const r=replayPaperMomentum(a);
    expect(r.completed.length).toBe(0);
    expect(r.unfilledExits).toBe(1);
    expect(r.openPositions).toBe(1);
  });
});


it("scores independent reference events without changing historical engine decisions",()=>{
 const a={...fixture(),from:at(360),to:at(1260)};
 const plain=replayPaperMomentum(a);
 const closes=[100,100,100,100,101,102,103,102,101,100,100,100,100,100,100];
 const referenceBars=closes.map((close,i)=>({timestamp:at(360+i*60),close}));
 const scored=replayPaperMomentum({...a,referenceBars});
 expect(scored.signals).toEqual(plain.signals);
 expect(scored.completed).toEqual(plain.completed);
 expect(scored.reversalValidation?.combined.bearish.referenceEvents).toBe(1);
 expect(scored.reversalValidation?.combined.bearish.missedEvents).toBe(1);
 expect(scored.reversalValidation?.strong.bearish.detectedEvents).toBe(0);
 expect(plain.reversalValidation).toBeNull();
});

it("separates blocked evaluations from valid-data WAIT decisions",()=>{
 const a=fixture();
 const unavailable=replayPaperMomentum({...a,trades:[],quotes:[]});
 expect(unavailable.blockedEvaluations).toBe(unavailable.evaluations);
 expect(unavailable.eligibleWaitEvaluations).toBe(0);
 expect(unavailable.blockedReasons["Trade data is missing or stale."]).toBe(unavailable.evaluations);
 const available=replayPaperMomentum(a);
 expect(available.eligibleWaitEvaluations).toBeGreaterThan(0);
 expect(available.eligibleWaitEvaluations+available.blockedEvaluations).toBe(available.actionSeconds.WAIT);
});

import { describe, expect, it } from "vitest";
import { analyzeClosedBars, evaluatePaperSignal, type PaperObservation, type PaperFeatures } from "./momentum-paper-engine";
import type { MomentumBar } from "./momentum-engine";

const start = Date.parse("2026-12-03T14:30:00Z");
const at = (seconds: number) => new Date(start + seconds * 1000).toISOString();
const bar = (minute: number, close = 10, volume = 100): MomentumBar => ({
  timestamp: at(minute * 60), open: close - .02, high: close + .03, low: close - .03, close, volume,
});
const features: PaperFeatures = {
  closedAt: at(1200), lastClose: 10, atr: .10, ema9: 9.95, ema20: 9.90, rsi: 60,
  vwap: 9.90, volumeRatio: 2, support: 9.8, resistance: 10.1,
  bullish: ["volume-breakout", "ema-pullback"], bearish: [], warmupBars: 40,
};
const observation = (seconds: number, price: number, extra: Partial<PaperObservation> = {}): PaperObservation => ({
  symbol: "TEST", rank: 1, name: "Test Common Stock", dailyChangePct: 12, sessionDate: "2026-12-03",
  trade: { price, at: at(seconds) }, quote: { bid: price - .01, ask: price + .01, at: at(seconds) },
  features, reason: null, ...extra,
});
const step = (seconds: number, price: number, previous?: ReturnType<typeof evaluatePaperSignal>, extra?: Partial<PaperObservation>) =>
  evaluatePaperSignal(observation(seconds, price, extra), previous, start + seconds * 1000);

describe("paper momentum mathematics", () => {
  it("uses only completed current bars and rejects future or missing-tail history", () => {
    const bars = Array.from({ length: 25 }, (_, i) => bar(i, 10 + i * .005));
    const a = analyzeClosedBars(bars, [], at(0), start + 24 * 60_000);
    const b = analyzeClosedBars([...bars.slice(0, 24), bar(24, 50, 99999)], [], at(0), start + 24 * 60_000);
    expect(a).toEqual(b);
    expect(a?.closedAt).toBe(at(24 * 60));
    expect(analyzeClosedBars(bars.filter((_, i) => i !== 21), [], at(0), start + 24 * 60_000)).toBeNull();
  });
  it("detects an actual closed breakout with increased recent bar volume", () => {
    const bars = Array.from({ length: 24 }, (_, i) => bar(i, 10 + i * .002));
    bars[23] = { timestamp: at(23 * 60), open: 10.025, high: 10.25, low: 10.02, close: 10.23, volume: 300 };
    const f = analyzeClosedBars(bars, [], at(0), start + 24 * 60_000);
    expect(f?.bullish).toContain("volume-breakout");
    expect(f?.volumeRatio).toBeCloseTo(3);
    expect(f?.atr).toBeGreaterThan(0);
    expect(f?.rsi).toBeGreaterThan(50);
  });
  it("only identifies a fair value gap after a later completed retest", () => {
    const warmup = Array.from({ length: 40 }, (_, i) => bar(-1000 + i));
    const bars = [bar(0),bar(1),bar(2),{ timestamp:at(180),open:10,low:9.99,high:10.30,close:10.28,volume:200 },
      { timestamp:at(240),open:10.31,low:10.29,high:10.38,close:10.34,volume:200 },
      { timestamp:at(300),open:10.34,low:10.28,high:10.40,close:10.36,volume:200 }];
    expect(analyzeClosedBars(bars,warmup,at(0),start+5*60_000)?.bullish??[]).not.toContain("fair-value-gap");
    expect(analyzeClosedBars(bars,warmup,at(0),start+6*60_000)?.bullish).toContain("fair-value-gap");
    const broken=[...bars.slice(0,5),{...bars[5],low:9.98}];
    expect(analyzeClosedBars(broken,warmup,at(0),start+6*60_000)?.bullish).not.toContain("fair-value-gap");
  });
  it("requires a closed structure break after a liquidity sweep", () => {
    const warmup=Array.from({ length:40 },(_,i)=>bar(-1000+i));
    const bars=Array.from({length:5},(_,i)=>bar(i));
    bars.push({timestamp:at(300),open:10,high:10.05,low:9.90,close:10.02,volume:100});
    bars.push({timestamp:at(360),open:10.02,high:10.13,low:10.01,close:10.12,volume:250});
    expect(analyzeClosedBars(bars,warmup,at(0),start+360_000)?.bullish).not.toContain("liquidity-sweep");
    expect(analyzeClosedBars(bars,warmup,at(0),start+420_000)?.bullish).toContain("liquidity-sweep");
  });
  it("MACD crossing uses a positive histogram after a nonpositive histogram", () => {
    const warmup=Array.from({length:40},(_,i)=>bar(-1000+i));
    const bars=Array.from({length:6},(_,i)=>bar(i));
    bars[5]={timestamp:at(300),open:10,high:10.23,low:9.99,close:10.22,volume:300};
    expect(analyzeClosedBars(bars,warmup,at(0),start+360_000)?.bullish).toContain("macd-cross");
    expect(analyzeClosedBars([...bars,bar(6,10.22,300)],warmup,at(0),start+420_000)?.bullish).not.toContain("macd-cross");
  });
  it("uses prior completed session only for warmup, not current session VWAP or patterns", () => {
    const warmup = Array.from({ length: 40 }, (_, i) => bar(-1000 + i, 9.9));
    const bars = Array.from({ length: 6 }, (_, i) => bar(i, 10));
    const f = analyzeClosedBars(bars, warmup, at(0), start + 6 * 60_000);
    expect(f?.warmupBars).toBe(40);
    expect(f?.vwap).toBeCloseTo(10);
    expect(f?.bullish).not.toContain("volume-breakout");
    expect(f?.closedAt).toBe(at(360));
  });
});

describe("seconds-level paper state", () => {
  it("does not promote a single sampled trade or count repeated provider timestamps", () => {
    const a = step(1201, 10);
    const b = step(1211, 10.02, a);
    expect(b.action).toBe("WAIT");
    const repeated = evaluatePaperSignal(observation(1211, 10.02), b, start + 1212 * 1000);
    expect(repeated.action).toBe("WAIT");
    const c = step(1213, 10.025, repeated);
    expect(c.action).toBe("STRONG BUY");
    expect(c.paperEntry?.price).toBe(10.025);
  });
  it("uses HOLD after a confirmed paper entry without a new bullish trigger", () => {
    const a = step(1201, 10);
    const b = step(1211, 10.02, a);
    const c = step(1213, 10.025, b);
    const d = step(1216, 10.015, c, { features: { ...features, bullish: [] } });
    expect(d.action).toBe("HOLD");
    expect(d.paperEntry).toEqual(c.paperEntry);
  });
  it("invalidates an existing paper reference immediately at its protective price", () => {
    const a = step(1201, 10);
    const b = step(1211, 10.02, a);
    const c = step(1213, 10.025, b);
    const d = step(1214, 9.70, c);
    expect(d.action).toBe("STRONG SELL");
    expect(d.paperEntry).toBeNull();
    const e = step(1215, 9.71, d);
    expect(e.action).toBe("STRONG SELL"); // keep the invalidation visible through brief sampling changes
    expect(e.changedAt).toBe(d.changedAt);
  });
  it("uses WAIT, not a buy or sell instruction, for overextension without an entry", () => {
    const a = step(1201, 10.30);
    const b = step(1211, 10.40, a);
    expect(b.action).toBe("WAIT");
    expect(b.reason).toMatch(/overextend/i);
  });
  it("fails closed for stale trades, stale quotes, wide spread and missing candles", () => {
    const a = step(1201, 10);
    const b = step(1211, 10.02, a);
    const c = step(1213, 10.025, b);
    expect(evaluatePaperSignal(observation(1213, 10.025), c, start + 1230 * 1000).action).toBe("WAIT");
    expect(step(1214, 10.03, c, { quote: { bid: 9.8, ask: 10.3, at: at(1214) } }).reason).toMatch(/spread/i);
    expect(step(1214, 10.03, c, { features: null }).action).toBe("WAIT");
    expect(step(1214, 10.03, c, { quote: { bid: 10.02, ask: 10.04, at: at(1180) } }).reason).toMatch(/stale/i);
  });
  it("confirms a bearish paper setup rather than treating overextension alone as SELL", () => {
    const bearish={...features,bullish:[],bearish:["volume-breakout","macd-cross"] as PaperFeatures["bearish"],ema9:10.03,ema20:10.01};
    const a=step(1201,10,undefined,{features:bearish});
    const b=step(1211,9.98,a,{features:bearish});
    const c=step(1213,9.97,b,{features:bearish});
    expect(b.action).toBe("WAIT");
    expect(c.action).toBe("STRONG SELL");
    expect(c.paperEntry).toBeNull();
  });

  it("detects a confirmed sharp reversal from a recent high without a named candle setup", () => {
    const neutral={...features,bullish:[],bearish:[],lastClose:10.18,ema9:10.10,ema20:9.90};
    const a=step(1201,10.25,undefined,{features:neutral});
    const b=step(1211,10.08,a,{features:neutral});
    const c=step(1213,10.06,b,{features:neutral});
    expect(b.action).toBe("WAIT");
    expect(c.action).toBe("SELL");
    expect(c.reason).toMatch(/recent high/i);
    expect(c.paperEntry).toBeNull();
    const repeated=evaluatePaperSignal(observation(1211,10.08,{features:neutral}),b,start+1212*1000);
    expect(repeated.action).toBe("WAIT");
    expect(step(1213,10.06,b,{features:neutral,quote:{bid:9,ask:11,at:at(1213)}}).action).toBe("WAIT");
  });
  it("does not classify a shallow pullback or a flat weak market as a reversal", () => {
    const neutral={...features,bullish:[],bearish:[],lastClose:10.12,ema9:10.10};
    let a=step(1201,10.13,undefined,{features:neutral});
    a=step(1211,10.09,a,{features:neutral});
    expect(step(1213,10.08,a,{features:neutral}).action).toBe("WAIT");
    a=step(1201,10.08,undefined,{features:neutral});
    a=step(1211,10.00,a,{features:neutral});
    expect(step(1213,9.96,a,{features:neutral}).action).toBe("WAIT");
  });

  it("warns before a confirmed bearish reversal while retaining WAIT",()=>{
    const neutral={...features,bullish:[],bearish:[],lastClose:10.18,ema9:10.10,ema20:9.90};
    const a=step(1201,10.25,undefined,{features:neutral});
    const b=step(1207,10.22,a,{features:neutral});
    const c=step(1211,10.19,b,{features:neutral});
    expect(c.action).toBe("WAIT");
    expect(c.warning).toMatch(/weakening momentum/i);
    expect(c.warningAt).toBe(start+1211*1000);
    const d=step(1213,10.08,c,{features:neutral});
    const e=step(1215,10.06,d,{features:neutral});
    expect(e.action).toBe("SELL");
    expect(e.warning).toBeNull();
    expect(step(1213,10.18,c,{features:neutral,quote:{bid:9,ask:11,at:at(1213)}}).warning).toBeNull();
  });
  it("keeps a repeated weakening episode from creating another warning timestamp",()=>{
    const neutral={...features,bullish:[],bearish:[],lastClose:10.18,ema9:10.10};
    let a=step(1201,10.25,undefined,{features:neutral});
    a=step(1207,10.22,a,{features:neutral});
    const b=step(1211,10.19,a,{features:neutral});
    const c=step(1213,10.25,b,{features:neutral});
    const d=step(1219,10.22,c,{features:neutral});
    const e=step(1223,10.19,d,{features:neutral});
    expect(e.warning).toMatch(/weakening momentum/i);
    expect(e.warningAt).toBe(b.warningAt);
  });
  it("detects a bullish recovery watch without creating an unvalidated paper entry",()=>{
    const neutral={...features,bullish:[],bearish:[],lastClose:10.02,ema9:10.00,ema20:10.08,vwap:10.0};
    const a=step(1201,9.90,undefined,{features:neutral});
    const b=step(1211,10.06,a,{features:neutral});
    const c=step(1213,10.08,b,{features:neutral});
    expect(b.action).toBe("WAIT");
    expect(c.action).toBe("WAIT");
    expect(c.recoveryWatch).toMatch(/bullish recovery/i);
    expect(c.paperEntry).toBeNull();
    expect(c.recoveryWatchAt).toBe(start+1213*1000);
  });
  it("suppresses duplicate experimental sells within the same two-minute episode",()=>{
    const neutral={...features,bullish:[],bearish:[],lastClose:10.18,ema9:10.10,ema20:9.90};
    const a=step(1201,10.25,undefined,{features:neutral});
    const b=step(1211,10.08,a,{features:neutral});
    const c=step(1213,10.06,b,{features:neutral});
    expect(c.action).toBe("SELL");
    const d=step(1215,10.21,c,{features:neutral});
    const e=step(1221,10.07,d,{features:neutral});
    const f=step(1223,10.02,e,{features:neutral});
    expect(f.action).toBe("WAIT");
    expect(f.reason).toMatch(/already recorded/i);
  });
  it("resets the paper reference and tick history on a new session", () => {
    const a = step(1201, 10);
    const b = step(1211, 10.02, a);
    const c = step(1213, 10.025, b);
    const d = step(1214, 10.03, c, { sessionDate: "2026-12-04" });
    expect(d.action).toBe("WAIT");
    expect(d.paperEntry).toBeNull();
    expect(d.ticks.length).toBe(1);
  });
});

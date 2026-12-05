import {expect,it} from "vitest";
import {assessQuality,assessRollingQuality} from "./technical-quality";
import type {ChartBar} from "./chart-intervals";
const bars=(prices:number[]):ChartBar[]=>prices.map((close,i)=>({timestamp:new Date(i*60000).toISOString(),open:close-.01,high:close+.02,low:close-.08,close,volume:i>=prices.length-2?30000:10000}));
it("rejects missing data and spread, and distinguishes observed liquidity",()=>{
 const b=bars(Array.from({length:60},(_,i)=>100+i*.08));
 expect(assessQuality(b.slice(1),20).regime).toBe("unknown");
 const gapped=b.filter((_,i)=>i!==20);expect(assessQuality(gapped,20).direction).toBeNull();
 const result=assessQuality(b,null);expect(result.profile).toBe("liquid");expect(result.reasons.length).toBeGreaterThan(0);
});
it("blocks overextended breakout rather than chasing a large candle",()=>{
 const b=bars([...Array.from({length:58},(_,i)=>100+i*.08),110,111]);
 expect(assessQuality(b,20).reasons).toContain("Overextended from structure");
});
it("does not treat a one-candle breakout as confirmed",()=>{
 const b=bars([...Array.from({length:59},()=>100),101]);
 expect(assessQuality(b,20).setup).toBeNull();
});
import {qualityQualification,replayQualitySession} from "./technical-quality-replay";
it("never qualifies small or negative holdouts",()=>{
 const m={sessions:60,symbols:100,observations:500,expectancyPct:.1,profitFactor:1.5,stressExpectancyPct:.01};
 expect(qualityQualification(m)).toBe(true);
 expect(qualityQualification({...m,observations:4})).toBe(false);
 expect(qualityQualification({...m,stressExpectancyPct:-.01})).toBe(false);
});
it("rejects a session with missing opening history",()=>{
 const b=bars(Array.from({length:60},(_,i)=>100+i*.08));
 expect(replayQualitySession(b,{symbol:"TEST",sessionStart:new Date(-60000).toISOString(),spreadBps:20,costBpsPerSide:12,horizon:15})).toEqual([]);
});
it("recognizes symmetric directional breakout evidence with a structural risk reference",()=>{
 const up=bars(Array.from({length:62},(_,i)=>80+i*.2));
 const bull=assessQuality(up,20);
 expect(bull.direction).toBe("bullish");expect(bull.setup).toBe("breakout");
 expect(bull.reasons).toEqual([]);expect(bull.stop).toBeLessThan(up.at(-1)!.close);expect(bull.target).toBeGreaterThan(up.at(-1)!.close);
 const down=up.map(b=>({...b,open:180-b.open,high:180-b.low,low:180-b.high,close:180-b.close}));
 const bear=assessQuality(down,20);expect(bear.direction).toBe("bearish");expect(bear.reasons).toEqual([]);
 expect(bear.stop).toBeGreaterThan(down.at(-1)!.close);expect(bear.target).toBeLessThan(down.at(-1)!.close);
});
it("distinguishes a bearish failed-break reversal from breakout continuation",()=>{
 const b=bars([...Array.from({length:58},(_,i)=>100+(i%2)*.5),100.3,99.9]);
 b[58]={...b[58],high:101,low:100.2,open:100.4};
 const result=assessQuality(b,20);
 expect(result.setup).toBe("reversal");expect(result.direction).toBe("bearish");
 const mirrored=b.map(x=>({...x,open:200-x.open,high:200-x.low,low:200-x.high,close:200-x.close}));
 expect(assessQuality(mirrored,20).direction).toBe("bullish");
});

it("rolling variant resumes only after 60 consecutive bars, never fills a gap",()=>{
 const b=bars(Array.from({length:65},(_,i)=>80+i*.2)).filter((_,i)=>i!==2);
 expect(assessQuality(b,20).regime).toBe("unknown");
 expect(assessRollingQuality(b,20).regime).toBe("trend");
 expect(assessRollingQuality(b.filter((_,i)=>i!==30),20).regime).toBe("unknown");
});

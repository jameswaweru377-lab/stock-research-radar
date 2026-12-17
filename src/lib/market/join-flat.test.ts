import {expect,it} from "vitest";
import {joinFlat} from "./join-flat";
import type {ChartBar} from "./chart-intervals";

const at=(i:number)=>new Date(Date.UTC(2026,11,17,14,30+i)).toISOString();
const bar=(i:number,open:number,close:number,volume=10):ChartBar=>({timestamp:at(i),open,close,high:Math.max(open,close)+.01,low:Math.min(open,close)-.01,volume});

it("joins flat minutes forward until the candle has a body, and loses no price or share",()=>{
 const raw=[bar(0,10,11),bar(1,11,11),bar(2,11,11),bar(3,11,10.5),bar(4,10.5,12)];
 const {bars,group}=joinFlat(raw);
 expect(group).toEqual([0,1,1,1,2]);
 expect(bars[1]).toEqual({timestamp:at(1),open:11,close:10.5,high:11.01,low:10.49,volume:30,through:at(3)});
 expect(bars.reduce((n,b)=>n+b.volume,0)).toBe(50);
});
it("folds a flat newest minute into the candle before it, and splits it out once it moves",()=>{
 const raw=[bar(0,10,11),bar(1,11,12)];
 expect(joinFlat([...raw,bar(2,12,12)]).bars).toHaveLength(2);
 expect(joinFlat([...raw,bar(2,12,12.5)]).bars).toHaveLength(3);
});
it("does not regroup finished candles when new ones arrive",()=>{
 const raw=Array.from({length:150},(_,i)=>bar(i,100+Math.sin(i/7),100+Math.sin((i+1)/7)+(i%3?0:.1)));
 const before=joinFlat(raw.slice(0,120)).bars.slice(0,-2);
 expect(joinFlat(raw).bars.slice(0,before.length)).toEqual(before);
});
it("keeps both sides of the opening bell apart",()=>{
 const raw=[bar(0,10,11),bar(1,11,11),bar(2,11,11),bar(3,11,12)],bell=(a:ChartBar,b:ChartBar)=>(a.through??a.timestamp)<at(2)&&b.timestamp>=at(2);
 expect(joinFlat(raw,bell).group).toEqual([0,0,1,1]);
});
it("handles no trades and a price that never moves",()=>{
 expect(joinFlat([])).toEqual({bars:[],group:[]});
 expect(joinFlat([bar(0,5,5),bar(1,5,5)]).bars).toHaveLength(1);
});

import {expect,it} from "vitest";
import {momentumKind,priceTicks,readableRange,stepPath,volumeTop} from "./chart-steps";

it("names each momentum step by its side and direction",()=>{
 const v=[null,1,2,1.5,-1,-2,-1];
 expect(v.map((_,i)=>momentumKind(v,i))).toEqual([null,0,0,1,2,2,3]);
});
it("cuts off only a single giant volume",()=>{
 expect(volumeTop([10,12,100])).toBeCloseTo(15.6);
 expect(volumeTop([10,60,100])).toBe(100);
 expect(volumeTop([7])).toBe(7);
 expect(volumeTop([])).toBeGreaterThan(0);
});
it("does not let one odd print squash the candles",()=>{
 const normal={open:129.2,close:129.3,high:129.4,low:129.1};
 expect(readableRange([normal,{open:129.3,close:130.3,high:130.4,low:124.1}]).low).toBeCloseTo(128.815);
 expect(readableRange([{open:5,close:5,high:6,low:4}])).toEqual({low:4,high:6});
});
it("draws steps above and below the floor",()=>{
 expect(stepPath(0,20,10,50)).toBe("M0 50V17Q0 10 7 10H13Q20 10 20 17V50Z");
 expect(stepPath(0,20,70,50)).toBe("M0 50V63Q0 70 7 70H13Q20 70 20 63V50Z");
});
it("puts grid lines on round prices",()=>{
 expect(priceTicks(131.3,135.4,9)).toEqual([131.5,132,132.5,133,133.5,134,134.5,135]);
 expect(priceTicks(1.49,3.65,9)).toEqual([1.5,1.75,2,2.25,2.5,2.75,3,3.25,3.5]);
});

import {describe,expect,it} from "vitest";
import {noticeTrend} from "./notice-price-trend";

const bars=[10,12,11].map((close,i)=>({timestamp:`2026-01-0${i+2}T00:00:00Z`,close}));
const valid={status:"ok",symbol:"TEST",source:"Test feed",bars};

describe("notification price trend",()=>{
 it("accepts recent ordered closes",()=>expect(noticeTrend(valid,"TEST")?.bars).toEqual(bars));
 it("does not draw the wrong symbol or an unavailable feed",()=>{
  expect(noticeTrend(valid,"OTHER")).toBeNull();
  expect(noticeTrend({...valid,status:"unavailable"},"TEST")).toBeNull();
 });
 it("does not draw missing, nonpositive, duplicate, or unordered prices",()=>{
  for(const invalid of [bars.slice(0,2),[{...bars[0],close:0},...bars.slice(1)],[bars[0],bars[0],bars[2]],[...bars].reverse()]){
   expect(noticeTrend({...valid,bars:invalid},"TEST")).toBeNull();
  }
 });
});

import {expect,it} from "vitest";
import {atr14,averageHourRange,completeMinutes,hypotheticalExit,moment} from "./trade";
import {easternInstant,eventWarning,upcomingEvents} from "./events";
const bars=Array.from({length:60},(_,i)=>({timestamp:new Date(Date.UTC(2026,11,7,14,30+i)).toISOString(),open:100,high:101,low:99,close:100,volume:10}));
it("uses observed closed minutes and honest ATR/hour range",()=>{
 expect(atr14(bars)).toBeCloseTo(2);expect(atr14(bars.slice(0,14))).toBeNull();expect(averageHourRange(bars)).toBe(2);
 expect(completeMinutes(bars,Date.parse(bars[59].timestamp))).toHaveLength(59);
});
it("keeps thin stocks usable: minutes without a trade are skipped, not a reset",()=>{
 const thin=bars.filter((_,i)=>i%3!==1);
 expect(completeMinutes(thin,Infinity)).toHaveLength(40);
 expect(atr14(completeMinutes(thin,Infinity))).toBeCloseTo(2);
 expect(averageHourRange(thin)).toBe(2);
 expect(averageHourRange(bars.slice(0,30))).toBeNull();
 const late=[...bars,{...bars[0],timestamp:new Date(Date.UTC(2026,11,7,15,40)).toISOString(),high:110}];
 expect(averageHourRange(late)).toBe(11);
});
it("never calls a missing risk observation safe and flags scheduled news",()=>{
 expect(moment({C:null,F:false},"regular",null).tone).toBe("🟡");
 expect(moment({C:false,F:false},"closed",null).tone).toBe("🟡");
 expect(moment({C:false,F:false},"regular","News").tone).toBe("🔴");
 expect(moment({C:true,F:false},"regular",null).tone).toBe("🔴");
});
it("calculates hypothetical loss without promising a bound",()=>{
 expect(hypotheticalExit(10,100,2)).toEqual({exit:97,loss:30});expect(hypotheticalExit(10,1,2)).toBeNull();expect(hypotheticalExit(0,100,2)).toBeNull();
});
it("converts official Eastern dates, including DST, and raises a ten-minute warning",()=>{
 expect(easternInstant("2026-12-09","14:00")).toBe("2026-12-09T19:00:00.000Z");
 expect(easternInstant("2027-07-28","14:00")).toBe("2027-07-28T18:00:00.000Z");
 const now=new Date("2026-12-09T18:50:00Z");const events=upcomingEvents("NVDA",now);
 expect(eventWarning(events,now.valueOf())).toBe("Big news in 10 min, swings likely");
 expect(upcomingEvents("NVDA",new Date("2027-10-27T12:00:00Z")).some(e=>e.title.includes("Fed")&&e.at.startsWith("2027-10-27"))).toBe(false);
});
it("ignores legacy VWAP flag from cached responses",()=>{
 const legacy={B:true,C:false,F:false};
 expect(moment(legacy,"regular",null).label).toBe("No measured warning");
});

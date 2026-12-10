import {expect,it} from "vitest";
import {keepMinutes,type CopilotReading} from "./trade";
const bar={timestamp:"2026-12-10T19:36:00Z",open:1,high:2,low:1,close:2,volume:5};
const good={symbol:"SNDK",asOf:"2026-12-10T19:52:00Z",minuteBars:[bar],minuteAtr:.4,hourRange:2.9,minuteSource:"SIP",minuteAsOf:bar.timestamp,premarket:{high:92,low:89,asOf:bar.timestamp},spread:null} as unknown as CopilotReading;
const gap={...good,asOf:"2026-12-10T19:52:10Z",minuteBars:[],minuteAtr:null,hourRange:null,minuteSource:null,minuteAsOf:null,premarket:null,live:{price:87.5,asOf:"2026-12-10T19:52:09Z"}};
it("keeps the last minute figures, with their time, when one refresh has none",()=>{
 const kept=keepMinutes(good,gap);
 expect(kept).toMatchObject({hourRange:2.9,minuteAtr:.4,minuteAsOf:bar.timestamp,premarket:good.premarket,asOf:gap.asOf,live:gap.live});
 expect(kept.minuteBars).toHaveLength(1);
});
it("uses new data when it arrives and never carries old or other-stock figures",()=>{
 expect(keepMinutes(gap as CopilotReading,good)).toBe(good);
 expect(keepMinutes(null,gap)).toBe(gap);
 expect(keepMinutes({...good,symbol:"NVDA"},gap)).toBe(gap);
 const late={...gap,asOf:"2026-12-10T20:07:00Z"};
 expect(keepMinutes(good,late)).toBe(late);
});

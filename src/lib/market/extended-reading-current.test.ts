import {expect,it} from "vitest";
import {extendedReadingIsCurrent} from "./extended-hours";

const at=(iso:string)=>new Date(iso);
it("shows a pre-market quote only until the regular session has settled (Fri 11 Dec 2026, open 14:30 UTC)",()=>{
 const pre={phase:"pre-market" as const};
 expect(extendedReadingIsCurrent(pre,at("2026-12-11T14:00:00Z"))).toBe(true);  // 09:00 ET pre-market
 expect(extendedReadingIsCurrent(pre,at("2026-12-11T14:40:00Z"))).toBe(true);  // delayed data still pre-market
 expect(extendedReadingIsCurrent(pre,at("2026-12-11T15:00:00Z"))).toBe(false); // the YSXT case: regular trading
 expect(extendedReadingIsCurrent(pre,at("2026-12-11T21:05:00Z"))).toBe(false); // after the close, morning quote is old
});
it("shows an after-hours quote outside regular trading only",()=>{
 const after={phase:"after-hours" as const};
 expect(extendedReadingIsCurrent(after,at("2026-12-11T22:00:00Z"))).toBe(true);
 expect(extendedReadingIsCurrent(after,at("2026-12-11T13:00:00Z"))).toBe(true);
 expect(extendedReadingIsCurrent(after,at("2026-12-11T16:00:00Z"))).toBe(false);
});

import {expect,it} from "vitest";
import {fact,relativeVolume,normalDayVolume,averageDailyVolume,estimateDollarVolume,median} from "./index";
import {formatFact} from "./format";
it("preserves genuine zeros, rejects missing baselines and invalid provenance",()=>{
 expect(relativeVolume(0,10)).toBe(0);expect(relativeVolume(1,0)).toBeNull();expect(relativeVolume(-1,10)).toBeNull();
 expect(normalDayVolume(35,100)).toBe(35);expect(normalDayVolume(35,null)).toBeNull();
 expect(estimateDollarVolume(10,20)).toBe(200);expect(estimateDollarVolume(0,20)).toBeNull();
 expect(averageDailyVolume(Array(20).fill(100))).toBe(100);expect(averageDailyVolume(Array(19).fill(100))).toBeNull();
 expect(median([1,99,3,5])).toBe(4);expect(median([])).toBeNull();
 const stale=fact(35,"percent of normal day","SIP","2026-12-04",true);
 expect(stale.status).toBe("stale");expect(formatFact(stale)).toBe("35.0% of a normal day · Stale");
 expect(fact(0,"percent","SIP",null)).toMatchObject({status:"unavailable",value:null});
});

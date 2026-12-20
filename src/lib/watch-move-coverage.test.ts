import {expect,it} from "vitest";
import {groupWatchMoves,watchCoverageNote} from "./watch-move-coverage";

it("never files an absent price change under gains or assumes it is flat",()=>{
 const quote=(changePercent:number|null)=>({changePercent});
 const rows=[{s:"up",quote:quote(2)},{s:"down",quote:quote(-4)},{s:"flat",quote:quote(0)},{s:"invalid",quote:quote(NaN)},{s:"null",quote:quote(null)},{s:"missing"}];
 const groups=groupWatchMoves(rows);
 expect(groups.gained.map(r=>r.s)).toEqual(["up"]);
 expect(groups.lost.map(r=>r.s)).toEqual(["down"]);
 expect(groups.unchanged.map(r=>r.s)).toEqual(["flat"]);
 expect(groups.unavailable.map(r=>r.s)).toEqual(["invalid","null","missing"]);
 expect(groups.gainShare).toBeCloseTo(.35);
});
it("counts actual coverage without claiming that every source was checked",()=>{
 expect(watchCoverageNote(3,5)).toBe("Price changes available for 3 of 5 saved stocks.");
 expect(watchCoverageNote(0,1)).toBe("Price changes available for 0 of 1 saved stock.");
});

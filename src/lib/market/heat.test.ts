import {expect,it} from "vitest";
import {heatShare} from "./heat";
it("scales the colour by move size",()=>{
 expect(heatShare(undefined)).toBe(0);expect(heatShare(NaN)).toBe(0);
 expect(heatShare(0.1)).toBe(0.12);expect(heatShare(-2.5)).toBe(0.5);expect(heatShare(9)).toBe(1);
});

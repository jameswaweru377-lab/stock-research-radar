import {expect,it} from "vitest";
import {nextOpenLabel} from "./market-today";
it("names the next regular US session in East Africa time",()=>{
 expect(nextOpenLabel(new Date("2026-12-11T13:00:00Z"))).toBe("Today 17:30 EAT");
 expect(nextOpenLabel(new Date("2026-12-11T15:00:00Z"))).toBe("Open now");
 expect(nextOpenLabel(new Date("2026-12-12T09:00:00Z"))).toBe("Mon 17:30 EAT");
});

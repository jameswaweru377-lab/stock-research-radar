import {expect,it} from "vitest";
import {readableAsOf} from "./market-facts-strip";
it("shows times in East Africa time and dates as dates",()=>{
 expect(readableAsOf("2026-12-11T12:00:00.000Z")).toBe("Fri 11 Dec, 15:00 EAT");
 expect(readableAsOf("2026-12-10")).toBe("Thu 10 Dec");
 expect(readableAsOf("unknown")).toBe("unknown");
});

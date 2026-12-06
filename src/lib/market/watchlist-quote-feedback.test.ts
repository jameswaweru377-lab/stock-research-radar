import {describe,it,expect} from "vitest";
import {watchPriceFlash} from "./watchlist-quote-feedback";
const q=(price:number,date="2026-12-04")=>({price,date});
describe("watchlist quote feedback",()=>{
 it("flashes only genuine changed values from the same or newer session",()=>{expect(watchPriceFlash(q(10),q(11))).toBe("up");expect(watchPriceFlash(q(10),q(9,"2026-12-07"))).toBe("down");expect(watchPriceFlash(q(10),q(11,"2026-12-03"))).toBeNull();});
 it("does not flash initial, missing, unchanged or invalid values",()=>{expect(watchPriceFlash(undefined,q(10))).toBeNull();expect(watchPriceFlash(q(10),undefined)).toBeNull();expect(watchPriceFlash(q(10),q(10))).toBeNull();expect(watchPriceFlash(q(10),q(NaN))).toBeNull();});
});

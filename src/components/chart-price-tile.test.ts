import {expect,it} from "vitest";
import {tileReading} from "./chart-price-tile";

it("compares the live price with the last official close, and shows the official day when closed",()=>{
 const close={price:100,changePercent:2};
 expect(tileReading({close:108},close,"regular")).toEqual({price:108,change:expect.closeTo(8),since:"today"});
 expect(tileReading({close:99},close,"overnight")).toMatchObject({price:99,change:expect.closeTo(-1),since:"since the close"});
 expect(tileReading({close:99},close,"closed")).toEqual({price:100,change:2,since:"on the last day"});
 expect(tileReading({close:99},undefined,"regular").change).toBeNull();
 expect(tileReading(undefined,undefined,"regular").price).toBeNull();
});

import {expect,it} from "vitest";
import {RETRY_MS,retryAfterFailure} from "./use-session-quotes";

const interval=600_000,checked=1_000_000;
it("asks again a minute after live prices failed in regular hours",()=>{
 const last=retryAfterFailure(checked,checked,interval,true,"regular");
 expect(checked+RETRY_MS-last).toBe(interval);
 expect(checked+RETRY_MS-1-last).toBeLessThan(interval);
});
it("keeps the usual interval when live prices arrived or the market is not in regular hours",()=>{
 expect(retryAfterFailure(checked,checked,interval,false,"regular")).toBe(checked);
 expect(retryAfterFailure(checked,checked,interval,true,"after-hours")).toBe(checked);
});

import {describe,expect,it,vi} from "vitest";
import {runPushCron} from "./push-cron";
import type {DailyReport} from "./daily-report";
const clock=()=>new Date("2026-11-28T09:00:00Z");
const ready={status:"stored" as const,report:{session:"2026-11-27"} as DailyReport};
describe("bounded scheduled push",()=>{
 it("never checks storage or sends when disabled or on a weekend candidate",async()=>{const read=vi.fn(async()=>ready),send=vi.fn();expect((await runPushCron({enabled:false,clock,read,send})).status).toBe("disabled");expect((await runPushCron({enabled:true,clock:()=>new Date("2026-11-29T09:00Z"),read,send})).status).toBe("skipped");expect(read).not.toHaveBeenCalled();expect(send).not.toHaveBeenCalled()});
 it("only attempts delivery for a confirmed archived prior NY weekday",async()=>{const send=vi.fn(async()=>({status:"attempted" as const,attempted:1,accepted:1,expired:0}));expect(await runPushCron({enabled:true,clock,read:async()=>ready,send})).toEqual({status:"attempted",attempted:1,accepted:1,expired:0});expect(send).toHaveBeenCalledWith("2026-11-27");});
 it("never sends when report storage is empty, unavailable or outdated",async()=>{const send=vi.fn();for(const result of [{status:"empty" as const,report:null},{status:"unavailable" as const,report:null},{...ready,report:{session:"2026-11-26"} as DailyReport}])expect((await runPushCron({enabled:true,clock,read:async()=>result,send})).status).not.toBe("attempted");expect(send).not.toHaveBeenCalled()});
});

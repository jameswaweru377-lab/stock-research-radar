import {expect,it,vi} from "vitest";
import {runScheduled} from "./scheduled.mjs";
const tick=when=>({cron:"*/15 * * * *",scheduledTime:Date.parse(when)});
const env={RADAR_WORKFLOW_ENABLED:"true",RADAR_STUDIO_REPORT_TOKEN:"a".repeat(64)};
const log=()=>{};
it("does not dispatch on disabled configuration or weekend without due jobs",async()=>{
 const fetcher=vi.fn();
 expect(await runScheduled(tick("2026-12-07T15:00:00Z"),{},fetcher,log)).toEqual({status:"skipped"});
 expect(await runScheduled(tick("2026-12-06T15:00:00Z"),env,fetcher,log)).toEqual({status:"skipped"});
 expect(fetcher).not.toHaveBeenCalled();
});
it("dispatches only due issuer and momentum jobs after authenticated readiness",async()=>{
 const fetcher=vi.fn().mockResolvedValueOnce(Response.json({status:"ready",version:1,issuerSlots:true,momentumSlots:true})).mockResolvedValueOnce(Response.json({status:"completed"})).mockResolvedValueOnce(Response.json({status:"completed"}));
 expect(await runScheduled(tick("2026-12-07T15:00:00Z"),env,fetcher,log)).toEqual({status:"completed",jobs:["issuer","momentum"]});
 expect(fetcher.mock.calls.slice(1).map(c=>JSON.parse(c[1].body).job)).toEqual(["issuer","momentum"]);
 expect(fetcher.mock.calls.every(c=>c[0]==="https://stock-research-radar.vercel.app/api/studio/workflow")).toBe(true);
});
it("calls this same Worker, not Vercel, when the self binding exists",async()=>{
 const self={fetch:vi.fn().mockResolvedValueOnce(Response.json({status:"ready",version:1,issuerSlots:true,momentumSlots:true})).mockResolvedValue(Response.json({status:"completed"}))};
 const other=vi.fn();
 expect((await runScheduled(tick("2026-12-07T15:00:00Z"),{...env,WORKER_SELF_REFERENCE:self},other,log)).status).toBe("completed");
 expect(other).not.toHaveBeenCalled();
 expect(self.fetch.mock.calls.every(c=>c[0]==="https://stock-research-radar.jameswaweru377.workers.dev/api/studio/workflow")).toBe(true);
});
it("checks readiness once more after a passing 503, so a daily job is not lost",async()=>{
 const f=vi.fn().mockResolvedValueOnce(new Response("",{status:503})).mockResolvedValueOnce(Response.json({status:"ready",version:1})).mockResolvedValue(Response.json({status:"completed"}));
 expect((await runScheduled(tick("2026-12-07T13:00:00Z"),env,f,log,0)).status).toBe("completed");
});
it("keeps AI at existing due time, does not retry failed jobs, rejects failed readiness",async()=>{
 const f=vi.fn().mockResolvedValueOnce(new Response("",{status:503}));
 await expect(runScheduled(tick("2026-12-07T13:00:00Z"),env,f.mockResolvedValue(new Response("",{status:503})),log,0)).rejects.toThrow("readiness");expect(f).toHaveBeenCalledTimes(2);
 const g=vi.fn().mockResolvedValueOnce(Response.json({status:"ready",version:1})).mockResolvedValueOnce(new Response("",{status:503}));
 await expect(runScheduled(tick("2026-12-07T13:00:00Z"),env,g,log)).rejects.toThrow("luna");expect(g).toHaveBeenCalledTimes(2);
});

import {dailyScoreCapture} from "./scheduled.mjs";
it("rebuilds and saves the research snapshot on the 10-minute trigger, with the report token",async()=>{
 const fetch=vi.fn(async()=>new Response("{}"));
 const env={WORKER_SELF_REFERENCE:{fetch},RADAR_STUDIO_REPORT_TOKEN:"a".repeat(64)};
 const at=t=>({cron:"*/10 * * * *",scheduledTime:Date.parse(t)});
 expect((await dailyScoreCapture(at("2026-12-18T07:10:00Z"),env)).status).toBe("requested");
 expect((await dailyScoreCapture({cron:"*/15 * * * *",scheduledTime:0},env)).status).toBe("skipped");
 expect((await dailyScoreCapture(at("2026-12-18T07:15:00Z"),{WORKER_SELF_REFERENCE:{fetch}})).status).toBe("skipped");
 expect((await dailyScoreCapture({cron:"0 * * * *",scheduledTime:0},env)).status).toBe("skipped");
 expect(fetch).toHaveBeenCalledTimes(1);
 expect(fetch.mock.calls[0][0]).toContain("/api/studio?refresh=1");
});

import {dailyForwardTest} from "./scheduled.mjs";
it("adds the paper-test day only at 07:00 and 13:00 UTC, with the report token",async()=>{
 const fetch=vi.fn(async()=>new Response("{}"));
 const env={WORKER_SELF_REFERENCE:{fetch},RADAR_STUDIO_REPORT_TOKEN:"a".repeat(64)};
 const at=t=>({cron:"*/15 * * * *",scheduledTime:Date.parse(t)});
 expect((await dailyForwardTest(at("2026-12-18T07:15:00Z"),env)).status).toBe("skipped");
 expect((await dailyForwardTest(at("2026-12-18T07:00:00Z"),{WORKER_SELF_REFERENCE:{fetch}})).status).toBe("skipped");
 expect((await dailyForwardTest(at("2026-12-18T13:00:00Z"),env)).status).toBe("requested");
 expect(fetch).toHaveBeenCalledTimes(1);
 expect(fetch.mock.calls[0][1].method).toBe("POST");
});

import {dailyForwardMovers} from "./scheduled.mjs";
it("picks 15 minutes before the New York close, in summer, winter and on early-close days",async()=>{
 const env={WORKER_SELF_REFERENCE:{fetch:async()=>new Response("{}")},RADAR_STUDIO_REPORT_TOKEN:"a".repeat(64)};
 const at=async t=>(await dailyForwardMovers({cron:"*/15 * * * *",scheduledTime:Date.parse(t)},env)).status;
 expect(await at("2027-06-15T19:45:00Z")).toBe("requested");
 expect(await at("2027-06-15T20:45:00Z")).toBe("skipped");
 expect(await at("2026-12-24T17:45:00Z")).toBe("requested");
 expect(await at("2026-12-25T20:45:00Z")).toBe("skipped");
});
it("picks the day's movers at 20:45 UTC and only updates at 07:00 and 13:00 UTC",async()=>{
 const fetch=vi.fn(async()=>new Response("{}"));
 const env={WORKER_SELF_REFERENCE:{fetch},RADAR_STUDIO_REPORT_TOKEN:"a".repeat(64)};
 const at=t=>({cron:"*/15 * * * *",scheduledTime:Date.parse(t)});
 expect((await dailyForwardMovers(at("2026-12-18T20:30:00Z"),env)).status).toBe("skipped");
 expect((await dailyForwardMovers(at("2026-12-18T20:45:00Z"),env)).status).toBe("requested");
 expect(fetch.mock.calls[0][0]).toContain("forward-movers?pick=1");
 expect((await dailyForwardMovers(at("2026-12-18T07:00:00Z"),env)).status).toBe("requested");
 expect(fetch.mock.calls[1][0]).toMatch(/forward-movers$/);
 expect((await dailyForwardMovers(at("2026-12-18T07:00:00Z"),{WORKER_SELF_REFERENCE:{fetch}})).status).toBe("skipped");
});

import {withBeat} from "./scheduled.mjs";
it("writes a heartbeat only when a job really ran, and a failure beat when it throws",async()=>{
 const put=vi.fn(async()=>{});const env={RESEARCH_ARCHIVE:{put}};
 await withBeat(env,"scores",async()=>({status:"skipped"}));
 await withBeat(env,"alerts",async()=>null);
 expect(put).not.toHaveBeenCalled();
 await withBeat(env,"scores",async()=>({status:"requested"}));
 expect(JSON.parse(put.mock.calls[0][1]).ok).toBe(true);
 await expect(withBeat(env,"paper",async()=>{throw Error("boom");})).rejects.toThrow("boom");
 expect(JSON.parse(put.mock.calls[1][1]).ok).toBe(false);
});

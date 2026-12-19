import {afterEach,expect,it,vi} from "vitest";
import {runSlotIssuerScreen} from "./market-wide-research.server";
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();vi.unstubAllGlobals();});
it("asks for few enough companies to stay under 50 outside requests in one Worker run",async()=>{
 vi.useFakeTimers({toFake:["Date"]});vi.setSystemTime(new Date("2026-12-21T15:00:00Z"));
 vi.stubEnv("RADAR_STUDIO_REPORT_ENABLED","true");
 vi.stubEnv("SUPABASE_URL","https://"+"a".repeat(20)+".supabase.co");
 vi.stubEnv("SUPABASE_PUBLISHABLE_KEY","sb_publishable_"+"b".repeat(24));
 vi.stubEnv("RADAR_STUDIO_REPORT_TOKEN","c".repeat(64));
 vi.stubEnv("RADAR_SEC_LIMIT_TOKEN","d".repeat(64));
 const asked:number[]=[];
 vi.stubGlobal("fetch",vi.fn(async(_url:unknown,init?:RequestInit)=>{asked.push(JSON.parse(String(init?.body)).p_requested);return Response.json({status:"paused"});}));
 expect((await runSlotIssuerScreen(25)).status).toBe("paused");
 expect(asked).toEqual([7]);
});
it("still runs where the CPU meter is missing, as on Cloudflare",async()=>{
 vi.useFakeTimers({toFake:["Date"]});vi.setSystemTime(new Date("2026-12-21T15:00:00Z"));
 vi.stubEnv("RADAR_STUDIO_REPORT_ENABLED","true");
 vi.stubEnv("SUPABASE_URL","https://"+"a".repeat(20)+".supabase.co");
 vi.stubEnv("SUPABASE_PUBLISHABLE_KEY","sb_publishable_"+"b".repeat(24));
 vi.stubEnv("RADAR_STUDIO_REPORT_TOKEN","c".repeat(64));
 vi.stubEnv("RADAR_SEC_LIMIT_TOKEN","d".repeat(64));
 vi.spyOn(process,"cpuUsage").mockImplementation(()=>{throw Error("The process.cpuUsage method is not implemented");});
 vi.stubGlobal("fetch",vi.fn(async()=>Response.json({status:"paused"})));
 expect((await runSlotIssuerScreen(25)).status).toBe("paused");
});

import {describe,it,expect,vi} from "vitest";
import {readMomentumScanStatus,claimMomentumScan} from "./momentum-scan-status.server";
const config={url:"https://fixture.supabase.co",token:"a".repeat(64),publishableKey:"fixture"};
describe("scan ledger status",()=>{
 it("distinguishes a successful empty ledger from unavailable, unauthorized or invalid data",async()=>{
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json(null)).mockResolvedValueOnce(new Response(null,{status:403})).mockResolvedValueOnce(Response.json({status:"completed"}));
  expect(await readMomentumScanStatus({config,fetcher})).toEqual({status:"ready",scan:null});
  expect(await readMomentumScanStatus({config,fetcher})).toEqual({status:"unavailable",scan:null});
  expect(await readMomentumScanStatus({config,fetcher})).toEqual({status:"unavailable",scan:null});
 });
 it("preserves zero signals in a completed scan and verifies bounded token scoped RPC",async()=>{
  const scan={slot:"2026-12-03T15:30:00Z",status:"completed",universe:1200,requested:1200,fresh:630,candidates:6,assessed:6,detected:0,stored:0,completedAt:"2026-12-03T15:30:15Z"};
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json(scan)).mockResolvedValueOnce(Response.json("already-run"));
  expect(await readMomentumScanStatus({config,fetcher})).toEqual({status:"ready",scan});
  expect(await claimMomentumScan(scan.slot,{config,fetcher})).toBe("already-run");
  expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual({p_slot:scan.slot,p_token:config.token});
 });
});

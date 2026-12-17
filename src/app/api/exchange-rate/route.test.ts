import {afterEach,describe,expect,it,vi} from "vitest";
import {GET} from "./route";
const provider=(updatedMsAgo:number)=>vi.stubGlobal("fetch",vi.fn(async()=>Response.json({result:"success",rates:{KES:129.5},time_last_update_unix:Math.floor((Date.now()-updatedMsAgo)/1000)})));
describe("exchange-rate route",()=>{
 afterEach(()=>vi.unstubAllGlobals());
 it("returns a fresh rate with its age fields",async()=>{
  provider(3600_000);
  const body=await (await GET()).json();
  expect(body).toMatchObject({rate:129.5,stale:false,source:"ExchangeRate-API"});
  expect(Date.parse(body.retrievedAt)).toBeGreaterThanOrEqual(Date.parse(body.updatedAt));
 });
 it("marks a rate older than 48 hours as stale",async()=>{
  provider(49*3600_000);
  expect((await (await GET()).json()).stale).toBe(true);
 });
 it("rejects a future-dated rate",async()=>{
  provider(-3600_000);
  expect((await GET()).status).toBe(503);
 });
});

import {afterEach,describe,expect,it,vi} from "vitest";
const {privateEnabled,ownerFor,archive}=vi.hoisted(()=>({privateEnabled:vi.fn(),ownerFor:vi.fn(),archive:vi.fn()}));
vi.mock("@/lib/private-session",()=>({privateEnabled,ownerFor,accessCookie:"radar-access"}));
vi.mock("../../../../lib/studio/score-archive-r2",()=>({archiveBucket:archive}));
import {GET,POST} from "./route";
const url="https://example.test/api/market/forward-test";
afterEach(()=>{vi.resetAllMocks();delete process.env.RADAR_STUDIO_REPORT_TOKEN;});
describe("forward test endpoint",()=>{
 it("only shows results to the owner",async()=>{
  privateEnabled.mockReturnValue(true);ownerFor.mockResolvedValue(null);
  expect((await GET(new Request(url,{headers:{cookie:"radar-access=x"}}))).status).toBe(401);
 });
 it("says not started when the store is empty",async()=>{
  privateEnabled.mockReturnValue(true);ownerFor.mockResolvedValue({id:"o"});
  archive.mockReturnValue({get:async()=>null});
  expect(await (await GET(new Request(url,{headers:{cookie:"radar-access=x"}}))).json()).toEqual({status:"not-started"});
 });
 it("refuses to add days for anyone without the owner session or the daily-job token",async()=>{
  process.env.RADAR_STUDIO_REPORT_TOKEN="a".repeat(64);privateEnabled.mockReturnValue(true);ownerFor.mockResolvedValue(null);
  expect((await POST(new Request(url,{method:"POST",headers:{authorization:"Bearer "+"b".repeat(64)}}))).status).toBe(401);
  expect((await POST(new Request(url,{method:"POST"}))).status).toBe(401);
 });
});

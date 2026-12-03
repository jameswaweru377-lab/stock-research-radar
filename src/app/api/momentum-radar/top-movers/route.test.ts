import { afterEach, describe, expect, it, vi } from "vitest";
const {privateEnabled,ownerFor,getTopMoverPaperFeed}=vi.hoisted(()=>({privateEnabled:vi.fn(),ownerFor:vi.fn(),getTopMoverPaperFeed:vi.fn()}));
vi.mock("../../../../lib/private-session",()=>({privateEnabled,ownerFor,accessCookie:"radar-access"}));
vi.mock("../../../../lib/market/alpaca-paper-momentum.server",()=>({getTopMoverPaperFeed}));
import {GET} from "./route";
const url="https://radar.example/api/momentum-radar/top-movers";
afterEach(()=>vi.resetAllMocks());
describe("private paper top movers API",()=>{
 it("only lets the verified owner read a bounded feed without provider credentials",async()=>{
  privateEnabled.mockReturnValue(true);ownerFor.mockResolvedValue({id:"owner"});
  getTopMoverPaperFeed.mockResolvedValue({status:"ready",feed:"IEX",rows:[]});
  const response=await GET(new Request(url,{headers:{cookie:"radar-access=valid.jwt.token",origin:"https://radar.example","sec-fetch-site":"same-origin"}}));
  expect(response.status).toBe(200);expect(await response.json()).toMatchObject({status:"ready",feed:"IEX",rows:[]});
  expect(ownerFor).toHaveBeenCalledWith("valid.jwt.token");expect(getTopMoverPaperFeed).toHaveBeenCalledOnce();
  expect(response.headers.get("cache-control")).toContain("no-store");
 });
 it("rejects cross-origin calls, parameter injection and non-owner sessions before data acquisition",async()=>{
  privateEnabled.mockReturnValue(true);ownerFor.mockResolvedValue(null);
  expect((await GET(new Request(url+"?symbols=ANY"))).status).toBe(403);
  expect((await GET(new Request(url,{headers:{origin:"https://attacker.example"}}))).status).toBe(403);
  expect((await GET(new Request(url))).status).toBe(401);
  expect((await GET(new Request(url,{headers:{cookie:"radar-access=valid.jwt.token; radar-access=duplicate.jwt.token"}}))).status).toBe(401);
  expect(getTopMoverPaperFeed).not.toHaveBeenCalled();
 });
 it("returns a closed session with HTTP 200 and upstream failure with 503",async()=>{
  privateEnabled.mockReturnValue(true);ownerFor.mockResolvedValue({id:"owner"});
  getTopMoverPaperFeed.mockResolvedValueOnce({status:"closed",rows:[]}).mockResolvedValueOnce({status:"unavailable",rows:[],reason:"feed failed"});
  const req=()=>new Request(url,{headers:{cookie:"radar-access=valid.jwt.token"}});
  expect((await GET(req())).status).toBe(200);expect((await GET(req())).status).toBe(503);
 });
});

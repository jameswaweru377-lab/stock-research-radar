import {beforeEach,expect,it,vi} from "vitest";
const stub=vi.hoisted(()=>({enabled:vi.fn(),owner:vi.fn(),read:vi.fn(),session:vi.fn()}));
vi.mock("@/lib/private-session",()=>({privateEnabled:stub.enabled,accessCookie:"fixture",ownerFor:stub.owner}));
vi.mock("@/lib/market/listing-snapshot.server",()=>({readPortfolioSnowflake:stub.read}));
vi.mock("@/lib/studio/market-session",()=>({lastCompletedSipSession:stub.session}));
import {POST} from "./route";
const origin="https://example.test";
const req=(body:unknown,source=origin)=>new Request(origin+"/api/market/portfolio-snowflake",{method:"POST",headers:{"origin":source,"content-type":"application/json","cookie":"fixture=fake"},body:JSON.stringify(body)});
const fixture={session:"2026-12-18",issuers:{}};
beforeEach(()=>{vi.resetAllMocks();stub.enabled.mockReturnValue(true);stub.owner.mockResolvedValue({id:"fixture"});stub.read.mockResolvedValue(fixture);stub.session.mockReturnValue(fixture.session)});
it("denies cross-origin and unauthenticated calls before reading evidence",async()=>{
 expect((await POST(req({symbols:["AAA"]},"https://elsewhere.test"))).status).toBe(403);
 stub.owner.mockResolvedValue(null);
 expect((await POST(req({symbols:["AAA"]}))).status).toBe(401);
 expect(stub.read).not.toHaveBeenCalled();
});
it("accepts only exact ticker arrays, not names, quantities or monetary values",async()=>{
 expect((await POST(req({symbols:["AAA"],shares:[1]}))).status).toBe(400);
 expect((await POST(req({symbols:["Made up label"]}))).status).toBe(400);
 expect((await POST(req({symbols:Array(31).fill("AAA")}))).status).toBe(400);
 expect(stub.read).not.toHaveBeenCalled();
});
it("filters duplicates, refuses stale listings, and never caches a private response",async()=>{
 const ok=await POST(req({symbols:["AAA","BBB","AAA"]}));
 expect(stub.read).toHaveBeenCalledWith(["AAA","BBB"]);
 expect(ok.headers.get("Cache-Control")).toContain("private, no-store");
 expect((await ok.json()).evidence).toEqual(fixture);
 stub.session.mockReturnValue("2026-12-21");
 expect((await POST(req({symbols:["AAA"]}))).status).toBe(503);
});

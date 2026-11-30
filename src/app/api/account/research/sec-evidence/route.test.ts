import {expect,it,vi,beforeEach} from "vitest";
const mocks=vi.hoisted(()=>({owner:vi.fn(),privateSite:vi.fn(),load:vi.fn()}));
vi.mock("../../../../../lib/private-session",()=>({accessCookie:"radar-access",ownerFor:mocks.owner,privateEnabled:mocks.privateSite}));
vi.mock("../../../../../lib/sec/owner-research-server",()=>({ownerSecResearch:mocks.load,validSecResearchSymbol:(v:unknown)=>typeof v==="string"&&/^[A-Z][A-Z0-9.-]{0,9}$/.test(v),validArchivePart:(v:unknown)=>typeof v==="string"&&/^CIK\d{10}-submissions-\d{3}\.json$/.test(v)}));
import {GET} from "./route";
const req=(qs="symbol=AAPL&group=annual",headers:Record<string,string>={})=>new Request(`https://example.test/api/account/research/sec-evidence?${qs}`,{headers:{cookie:"radar-access=sample.token.value",...headers}});
beforeEach(()=>{vi.resetAllMocks();mocks.privateSite.mockReturnValue(true);});
it("requires private site, same-origin, unique valid parameters and verified owner",async()=>{
 mocks.privateSite.mockReturnValueOnce(false);expect((await GET(req())).status).toBe(403);
 expect((await GET(req(undefined,{"sec-fetch-site":"cross-site"}))).status).toBe(403);
 expect((await GET(req("symbol=AAPL&group=archive&part=https://evil.test/x"))).status).toBe(400);
 expect((await GET(req("symbol=AAPL&group=annual&group=archive"))).status).toBe(400);
 mocks.owner.mockResolvedValueOnce(null);expect((await GET(req())).status).toBe(401);
 expect(mocks.load).not.toHaveBeenCalled();
});
it("returns bounded private responses only after owner verification",async()=>{
 mocks.owner.mockResolvedValue({id:"owner"});mocks.load.mockResolvedValue({symbol:"AAPL",group:"annual",status:"ok"});
 const response=await GET(req());expect(response.status).toBe(200);expect(response.headers.get("cache-control")).toContain("private, no-store");expect(mocks.load).toHaveBeenCalledWith("AAPL","annual",undefined);
});

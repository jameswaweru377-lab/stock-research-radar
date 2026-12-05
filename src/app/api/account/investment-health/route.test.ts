import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
const {privateEnabled,ownerFor,actualInvestmentConfigStatus,readActualInvestment,ActualInvestmentError}=vi.hoisted(()=>({
 privateEnabled:vi.fn(),ownerFor:vi.fn(),actualInvestmentConfigStatus:vi.fn(),readActualInvestment:vi.fn(),ActualInvestmentError:class extends Error{stage:string;constructor(stage:string){super(stage);this.stage=stage;}}
}));
vi.mock("@/lib/private-session",()=>({privateEnabled,ownerFor,accessCookie:"radar-access"}));
vi.mock("@/lib/actual-investment",()=>({actualInvestmentConfigStatus,readActualInvestment,ActualInvestmentError}));
import {GET} from "./route";
const request=(headers:Record<string,string>={cookie:"radar-access=owner-token"})=>new Request("https://example.test/api/account/investment-health",{headers});
const checks={enabled:true,sheetIdConfigured:true,googleClientIdConfigured:true,googleClientSecretConfigured:true,googleRefreshTokenConfigured:true};
const source={overview:{retrieved_at_utc:"2026-12-01T17:19:41Z",quote_as_of_utc:"2026-12-01T17:19:41Z",portfolio_value:1000},holdings:[{ticker:"SECRET"}],transactions:[{ticker:"SECRET"}],history:[]};
beforeEach(()=>{
 privateEnabled.mockReturnValue(true);ownerFor.mockResolvedValue({id:"owner"});
 actualInvestmentConfigStatus.mockReturnValue(checks);readActualInvestment.mockResolvedValue(source);
});
afterEach(()=>vi.resetAllMocks());
describe("private investment health endpoint",()=>{
 it("returns only safe counts and timestamps to the authenticated owner",async()=>{
  const response=await GET(request({cookie:"radar-access=owner-token",origin:"https://example.test"}));
  expect(response.status).toBe(200);
  const body=await response.json();
  expect(body).toMatchObject({status:"ok",checks,summary:{retrievedAt:"2026-12-01T17:19:41Z",quoteAsOf:"2026-12-01T17:19:41Z",holdingsCount:1,transactionsCount:1,historyCount:0}});
  expect(JSON.stringify(body)).not.toContain("SECRET");
  expect(JSON.stringify(body)).not.toContain("portfolio_value");
  expect(response.headers.get("cache-control")).toContain("no-store");
 });
 it("rejects unauthenticated requests before reading the source",async()=>{
  ownerFor.mockResolvedValue(null);
  expect((await GET(request({}))).status).toBe(401);
  expect(readActualInvestment).not.toHaveBeenCalled();
 });
 it("rejects cross-origin and cross-site requests",async()=>{
  expect((await GET(request({cookie:"radar-access=owner-token",origin:"https://attacker.test"}))).status).toBe(403);
  expect((await GET(request({cookie:"radar-access=owner-token","sec-fetch-site":"cross-site"}))).status).toBe(403);
  expect(readActualInvestment).not.toHaveBeenCalled();
 });
 it("reports missing configuration as safe boolean checks",async()=>{
  actualInvestmentConfigStatus.mockReturnValue({...checks,googleRefreshTokenConfigured:false});
  const response=await GET(request());
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({status:"not_configured",checks:{googleRefreshTokenConfigured:false}});
  expect(readActualInvestment).not.toHaveBeenCalled();
 });
 it("returns a safe source failure stage without provider error details",async()=>{
  readActualInvestment.mockRejectedValue(new ActualInvestmentError("google_sheets"));
  const response=await GET(request());
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({status:"unavailable",reason:"google_sheets",checks});
 });
});

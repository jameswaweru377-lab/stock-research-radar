import {describe,it,expect,vi} from "vitest";
import {fetchSecResearchDocument,isAllowedSecResearchUrl} from "./filing-access";
const cfg={SEC_USER_AGENT:"Radar research contact ops@research-lab.edu",RADAR_PRIVATE_SITE_ENABLED:"true",SUPABASE_URL:"https://abcdefghijklmnopqrst.supabase.co",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_valid_test",RADAR_SEC_LIMIT_TOKEN:"x".repeat(43)};
const annual="https://www.sec.gov/Archives/edgar/data/320193/000032019326000001/example.htm";
describe("bounded SEC filing document retrieval",()=>{
 it("accepts only fixed official SEC GET endpoints and issuer filing document paths",()=>{
  for(const url of [annual,"https://www.sec.gov/Archives/edgar/data/320193/000032019326000001/ownership.xml","https://www.sec.gov/files/company_tickers.json","https://data.sec.gov/submissions/CIK0000320193.json","https://data.sec.gov/submissions/CIK0000320193-submissions-001.json","https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json"])expect(isAllowedSecResearchUrl(url)).toBe(true);
  for(const url of [annual+"?token=foo",annual+"#section",annual.replace("example.htm","../other.htm"),annual.replace("www.sec.gov","www.sec.gov.evil.test"),annual.replace("https://","http://"),annual.replace("example.htm","folder/other.xml"),"https://www.sec.gov@evil.test/files/company_tickers.json","https://data.sec.gov/submissions/CIK0000320193-submissions-001.json?x=1"])expect(isAllowedSecResearchUrl(url)).toBe(false);
 });
 it("fails closed before any SEC request if owner mode, shared limiter or permit is unavailable",async()=>{
  const fetcher=vi.fn(async()=>new Response("{}")),reserve=vi.fn(async()=>{throw Error("no permit")});
  await expect(fetchSecResearchDocument(annual,{env:{...cfg,RADAR_SEC_LIMIT_TOKEN:""},fetcher,reserve})).rejects.toThrow();
  expect(reserve).not.toHaveBeenCalled();
  await expect(fetchSecResearchDocument(annual,{env:cfg,fetcher,reserve})).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
 });
 it("uses a single permitted no-redirect request and caps decoded bytes, with no retry",async()=>{
  const reserve=vi.fn(async()=>{}),fetcher=vi.fn(async()=>new Response("<html>data</html>",{headers:{"Content-Type":"text/html"}}));
  expect(await fetchSecResearchDocument(annual,{env:cfg,fetcher,reserve})).toBe("<html>data</html>");
  expect(reserve).toHaveBeenCalledOnce();expect(fetcher).toHaveBeenCalledOnce();
  expect(fetcher).toHaveBeenCalledWith(annual,expect.objectContaining({method:"GET",redirect: "manual",cache:"no-store",headers:expect.objectContaining({"User-Agent":cfg.SEC_USER_AGENT})}));
  const denied=vi.fn(async()=>new Response("error",{status:429}));
  await expect(fetchSecResearchDocument(annual,{env:cfg,fetcher:denied,reserve})).rejects.toThrow();expect(denied).toHaveBeenCalledOnce();
  const huge=vi.fn(async()=>new Response("oversize",{headers:{"Content-Type":"text/html","Content-Length":"20000000"}}));
  await expect(fetchSecResearchDocument(annual,{env:cfg,fetcher:huge,reserve})).rejects.toThrow();
 });
});

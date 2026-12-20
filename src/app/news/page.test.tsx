import {describe,it,expect,vi,beforeEach} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
const mocks=vi.hoisted(()=>({owner:vi.fn(),privateEnabled:vi.fn(),read:vi.fn()}));
vi.mock("next/headers",()=>({cookies:async()=>({get:()=>({value:"private"})})}));
vi.mock("../../lib/private-session",()=>({privateEnabled:mocks.privateEnabled,ownerFor:mocks.owner,accessCookie:"access"}));
vi.mock("../../lib/studio/news-usage.server",()=>({readNewsUsage:mocks.read}));
import NewsPage from "./page";
beforeEach(()=>{vi.resetAllMocks();mocks.privateEnabled.mockReturnValue(true);mocks.owner.mockResolvedValue({id:"owner"});mocks.read.mockResolvedValue(null);});
describe("private News workspace",()=>{
 it("does not read telemetry for unauthorized visitors",async()=>{
  mocks.owner.mockResolvedValue(null);
  const html=renderToStaticMarkup(await NewsPage());
  expect(html).toContain("Owner sign-in is required");
  expect(mocks.read).not.toHaveBeenCalled();
 });
 it("renders an unavailable state instead of inventing usage",async()=>{
  const html=renderToStaticMarkup(await NewsPage());
  expect(html).toContain("Usage unavailable");
  expect(html).toContain("News settings");
  expect(mocks.read).toHaveBeenCalledOnce();
 });
 it("shows shared quota and distinguishes missing provider telemetry",async()=>{
  mocks.read.mockResolvedValue({day:"2026-12-20",asOf:"2026-12-20T19:00:00Z",finnhub:{dayUsed:20,minuteUsed:1,dayLimit:100,minuteLimit:20},rows:[]});
  const html=renderToStaticMarkup(await NewsPage());
  expect(html).toContain("80");
  expect(html).toContain("20 of 100 used");
  expect(html).toContain("Last 7 UTC days");
  expect(html).toContain("—");
 });
});

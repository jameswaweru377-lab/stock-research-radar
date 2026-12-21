import {renderToStaticMarkup} from "react-dom/server";
import {expect,it,vi} from "vitest";
const mocks=vi.hoisted(()=>({calendar:vi.fn(),dashboard:vi.fn()}));
vi.mock("@/lib/calendar/provider",()=>({getEarningsCalendar:mocks.calendar}));
vi.mock("@/lib/market/listing-snapshot.server",()=>({
 readListingSymbols:async()=>null,
 readQualityList:async()=>null,
 readStrongButDown:async()=>null,
 readStrongSnapshot:async()=>({session:null,windows:[],day:{up:[],down:[]}})
}));
vi.mock("@/components/studio-dashboard",()=>({StudioDashboard:(props:unknown)=>{mocks.dashboard(props);return <div>Today</div>;}}));
const {default:Home}=await import("./page");

it("returns the Today shell and known calendar dates without waiting for provider earnings",async()=>{
 vi.useFakeTimers();
 try{
  vi.setSystemTime(new Date("2026-12-21T12:00:00Z"));
  expect(renderToStaticMarkup(await Home())).toContain("Today");
  expect(mocks.calendar).not.toHaveBeenCalled();
  expect(mocks.dashboard).toHaveBeenCalledWith(expect.objectContaining({comingUpComplete:false,comingUp:expect.arrayContaining([expect.objectContaining({type:"closed"})])}));
 }finally{vi.useRealTimers();}
});

import {renderToStaticMarkup} from "react-dom/server";
import {expect,it,vi} from "vitest";
const mocks=vi.hoisted(()=>({calendar:vi.fn(),dashboard:vi.fn()}));
vi.mock("@/lib/calendar/provider",()=>({getEarningsCalendar:mocks.calendar}));
vi.mock("@/lib/market/listing-snapshot.server",()=>({
 readListingSymbols:async()=>null,
 readMomentumLeaders:async()=>({session:"2026-12-18",rows:Array.from({length:31},(_,i)=>({symbol:"S"+i,name:"Stock "+i,score:100-i}))}),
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
  const {risingMembers,risingRankedSession}=mocks.dashboard.mock.lastCall![0];
  expect(risingMembers).toHaveLength(30);
  expect(risingMembers.at(-1)).toEqual({symbol:"S29",name:"Stock 29"});
  expect(risingRankedSession).toBe("2026-12-18");
  expect(mocks.dashboard).toHaveBeenCalledWith(expect.objectContaining({comingUpComplete:false,comingUp:expect.arrayContaining([expect.objectContaining({type:"closed"})])}));
 }finally{vi.useRealTimers();}
});

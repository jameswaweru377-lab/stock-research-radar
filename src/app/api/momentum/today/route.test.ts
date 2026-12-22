import {expect,it,vi,afterEach} from "vitest";
import {GET} from "./route";
const {snapshots}=vi.hoisted(()=>({snapshots:vi.fn()}));
vi.mock("next/cache",()=>({unstable_cache:(fn:unknown)=>fn}));
vi.mock("../../../../lib/private-session",()=>({accessCookie:"owner",privateEnabled:()=>true,ownerFor:async()=>({})}));
vi.mock("../../../../lib/market/listing-snapshot.server",()=>({readMomentumLeaders:async()=>({session:"2026-12-17",rows:[{symbol:"TEST"}]})}));
vi.mock("../../../../lib/market/alpaca",async orig=>({...await orig<typeof import("../../../../lib/market/alpaca")>(),getAlpacaSnapshots:snapshots}));
afterEach(()=>{vi.resetAllMocks();vi.useRealTimers();});
it("rejects stale, future, undated, indicative and unmatched Today readings",async()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-18T18:00:00Z"));
 const valid={asOf:"2026-12-18T17:59:45Z",feed:"iex",price:101,priceKind:"last-trade",changePercent:1,previousCloseAsOf:"2026-12-17T05:00:00Z"};
 const read=async(patch:object)=>{
  snapshots.mockResolvedValue({TEST:{...valid,...patch}});
  return (await (await GET(new Request("https://example.test/api/momentum/today",{headers:{cookie:"owner=x"}}))).json()).quotes.TEST;
 };
 expect(await read({})).toMatchObject({price:101});
 for(const patch of [{asOf:undefined},{asOf:"2026-12-17T18:00Z"},{asOf:"2026-12-18T18:01Z"},{priceKind:"indicative-midpoint"},{previousCloseAsOf:"2026-12-16T05:00Z"}]){
  expect(await read(patch)).toBeUndefined();
 }
});

import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it,vi} from "vitest";
import {StrongStairs} from "./overview-reference";

vi.mock("next/navigation",()=>({useRouter:()=>({push:vi.fn()})}));
const live=vi.hoisted(()=>vi.fn());
vi.mock("./use-strong-session-moves",()=>({useStrongSessionMoves:live}));

vi.mock("./market-movers",()=>({
 MoverSides:({gainers}:{gainers:{symbol:string}[]})=><div>{gainers.map(x=>x.symbol).join(",")}</div>,
}));

const day={up:[{symbol:"ABC",name:"ABC",price:100,percentChange:5}],down:[]};
const render=(session:string|null,now="2026-12-20T17:00:00Z")=>
 renderToStaticMarkup(<StrongStairs day={day} session={session} now={new Date(now)}/>);

describe("Today’s completed-session movers",()=>{
 it("dates Friday’s close without calling it stale on Sunday",()=>{
  const html=render("2026-12-18");
  expect(html).toContain("Close of Fri, 18 Dec 2026");
  expect(html).toContain("ABC");
  expect(html).not.toContain("Showing older data");
 });
 it("labels older values with both the saved and expected session",()=>{
  const html=render("2026-12-17");
  expect(html).toContain("Showing older data");
  expect(html).toContain("Close of Thu, 17 Dec 2026");
  expect(html).toContain("Latest completed session: Fri, 18 Dec 2026");
  expect(html).toContain("ABC");
  expect(html).not.toContain("last full session");
 });
 it.each([null,"2026-02-31","2026-12-21"])("withholds moves from a missing, invalid, or future session %s",session=>{
  const html=render(session);
  expect(html).toContain("Session date unavailable");
  expect(html).not.toContain("ABC");
 });
 it("waits for delayed SIP after the early close, then expects that date",()=>{
  expect(render("2026-12-23","2026-12-24T18:14:59Z")).not.toContain("Showing older data");
  expect(render("2026-12-23","2026-12-24T18:15:00Z")).toContain("Latest completed session: Thu, 24 Dec 2026");
 });
});

it("replaces Friday with verified current Strong gains and losses and shows actual source coverage",()=>{
 live.mockReturnValueOnce({session:"2026-12-21",checkedAt:Date.parse("2026-12-21T19:00:03Z"),reading:{
  session:"2026-12-21",universeSession:"2026-12-18",checkedAt:"2026-12-21T19:00:02Z",total:330,requested:300,covered:260,feeds:["iex","delayed_sip"],
  up:[{symbol:"NEW",name:"New",price:110,percentChange:10,feed:"iex",asOf:"2026-12-21T18:59:00Z",priorAsOf:"2026-12-18T05:00:00Z"}],
  down:[{symbol:"FELL",name:"Fell",price:90,percentChange:-10,feed:"delayed_sip",asOf:"2026-12-21T18:44:00Z",priorAsOf:"2026-12-18T05:00:00Z"}],
 }});
 const html=render("2026-12-18","2026-12-21T19:00:00Z");
 expect(html).toContain("Current regular session");
 expect(html).toContain("260 of 330 strong companies");
 expect(html).toContain("IEX / SIP (15 min delayed)");
 expect(html).toContain("checked 300 companies");
 expect(html).toContain("NEW");
 expect(html).not.toContain("ABC");
 expect(html).not.toContain("Close of Fri");
});

it("explicitly labels Friday's close as the fallback while Monday is trading",()=>{
 live.mockReturnValueOnce({session:"2026-12-21",checkedAt:Date.parse("2026-12-21T19:00:03Z"),reading:null});
 const html=render("2026-12-18","2026-12-21T19:00:00Z");
 expect(html).toContain("Current-session moves unavailable.");
 expect(html).toContain("Close of Fri, 18 Dec 2026.");
 expect(html).not.toContain("Current regular session");
});

import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it,vi} from "vitest";
import {StrongStairs} from "./overview-reference";

vi.mock("next/navigation",()=>({useRouter:()=>({push:vi.fn()})}));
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

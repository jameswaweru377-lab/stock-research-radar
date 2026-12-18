import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it,vi} from "vitest";
vi.mock("next/link",()=>({default:({children}:{children:unknown})=><a>{children as never}</a>}));
vi.mock("../../components/job-badge",()=>({JobBadge:()=>null}));
import Page from "./page";
describe("live paper test page",()=>{
 it("shows the signal-strategy table preset to the same 25 stocks",()=>{
  const html=renderToStaticMarkup(<Page/>);
  expect(html).toContain("Walk-forward strategy validation");
  expect(html).toContain("25 unique symbols");
 });
});

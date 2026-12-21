import {renderToStaticMarkup} from "react-dom/server";
import {it,expect,vi} from "vitest";
import {RisingSessionCard} from "./rising-session-card";

vi.mock("./use-session-quotes",()=>({useSessionQuoteReading:()=>({quotes:{},snapshots:{},checkedAt:1})}));

it("identifies the frozen Rising steadily universe and quote gap separately on Today",()=>{
 const html=renderToStaticMarkup(<RisingSessionCard members={[{symbol:"NVDA",name:"Example company"}]} rankedSession="2026-11-30" now={new Date("2026-12-21T18:00:00Z")}/>);
 expect(html).toContain("Ranked top 30");
 expect(html).toContain("List dated Mon, 30 Nov 2026");
 expect(html).toContain("Regular session");
 expect(html).toContain("No current-session quotes");
 expect(html).not.toContain("Highest research scores");
});

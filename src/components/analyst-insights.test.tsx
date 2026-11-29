import {it,expect} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {AnalystInsights} from "./analyst-insights";
it("does not represent missing analyst coverage as a consensus",()=>{
 const result=renderToStaticMarkup(<AnalystInsights symbol="AAPL" news={null} now={Date.parse("2026-11-29T12:00:00Z")}/>);
 expect(result).toContain("Analyst consensus");
 expect(result).toContain("Unavailable");
 expect(result).toContain("not connected");
 expect(result).not.toContain("Strong buy");
});

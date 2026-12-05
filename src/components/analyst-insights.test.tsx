import {it,expect} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {AnalystInsights} from "./analyst-insights";
it("distinguishes aggregate recommendations from individual analyst forecasts",()=>{
 const result=renderToStaticMarkup(<AnalystInsights symbol="AAPL" news={null} now={Date.parse("2026-11-29T12:00:00Z")}/>);
 expect(result).toContain("Analyst consensus");
 expect(result).toContain("Unavailable");
 expect(result).toContain("aggregate of analyst ratings");
 expect(result).toContain("permanent free account");
 expect(result).toContain("No trial or paid plan");
 expect(result).not.toContain("Historical prediction accuracy</dt>");
 expect(result).not.toContain("not connected");
 expect(result).not.toContain("Strong buy");
});

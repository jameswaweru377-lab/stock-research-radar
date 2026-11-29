import {describe,it,expect} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {MultiYearReturns} from "./multi-year-returns";
import type {PerformanceEvidence} from "../lib/studio/types";
describe("multi-year returns",()=>{
 it("shows the observed return with source dates and does not fabricate unavailable values",()=>{
 const evidence={status:"ok",source:"Alpaca IEX daily",longReturns:{"2y":{percent:25,from:"2024-11-27",to:"2026-11-27",retrievedAt:"2026-11-29T00:00:00Z"},"3y":null,"5y":null}} as PerformanceEvidence;
 const html=renderToStaticMarkup(<MultiYearReturns evidence={evidence}/>);
 expect(html).toContain("+25.0%");
 expect(html).toContain("2024-11-27");
 expect(html).toContain("5Y");
 expect(html).toContain("N/A");
 });
});

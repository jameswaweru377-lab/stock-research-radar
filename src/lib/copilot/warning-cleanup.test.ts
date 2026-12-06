import {expect,it} from "vitest";
import {glossary} from "./glossary";
import {riskEvidence} from "../market/confirmed-risk";
import {defaultChartAnalysisFeatures,patternDrawingNote} from "../../components/chart-analysis-panel";
it("keeps the failed drawings out of default overlays and warnings",()=>{
 expect(defaultChartAnalysisFeatures).toEqual(["EMA trend","RSI","Relative volume"]);
 expect(patternDrawingNote).toMatch(/no better than random/);
 expect(Object.keys(riskEvidence)).toEqual(["C","F"]);
 expect(glossary.VWAP.join(" ")).not.toMatch(/warning|risk observation/i);
});

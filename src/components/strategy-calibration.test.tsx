import {expect,it} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {StrategyCalibration} from "./strategy-calibration";
it("displays held-out rates, missing reference observations and honest forward status",()=>{
 const html=renderToStaticMarkup(<StrategyCalibration rows={[]} status="ready"/>);
 for(const value of ["67.1%","87.5%","35.0%","875/1500","Ready; waiting for first sampled closed setup","0 qualified","135,731"])expect(html).toContain(value);
});
it("displays pending separately and directional marks only for directional observations",()=>{
 const html=renderToStaticMarkup(<StrategyCalibration status="ready" rows={[{rule:"fair-value-gap",direction:"bullish",observed:5,measured:3,matched:2,afterCostMatched:1,pending:1,missing:1}]}/>);
 expect(html).toContain("66.7% (2/3)");expect(html).toContain("33.3%");expect(html).toContain("1/1");
});

import {expect,it} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {QualityRankCard} from "./quality-rank";
const base={asof:"2026-11-30",month:"2026-11",stocks:1950,tier:"Supported by our data",signalLabels:{gross_profitability:"Gross profit vs assets",accruals:"Profit backed by cash (low accruals)"},forward:{score:{n:11,mean:0.03,t:2.1,right_direction:8},months:[]}};
it("shows the rank, its parts, the evidence tier and the forward check",()=>{
 const html=renderToStaticMarkup(<QualityRankCard data={{...base,row:{score:78,industry:"Pharmaceutical Products",signals:{gross_profitability:0.9}}}}/>);
 expect(html).toContain(">78</strong>");
 expect(html).toContain("Better than 78% of 1,950 US stocks");
 expect(html).toContain("Evidence: Supported by our data");
 expect(html).toContain("Not available");
 expect(html).toContain("right direction in 8 of 11");
 expect(html).not.toMatch(/\bBUY\b|\bSELL\b/);
});
it("explains when a stock is not ranked",()=>{
 expect(renderToStaticMarkup(<QualityRankCard data={{...base,row:null}}/>)).toContain("Not ranked this month");
});

import {expect,it} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {QualityRankCard} from "./quality-rank";
const base={asof:"2026-11-30",month:"2026-11",stocks:1950,tier:"Supported by our data",signalLabels:{profitability:"Profit vs assets",value:"Value (earnings vs price)",growth:"Revenue growth"},forward:{top20:{n:11,mean:0.014,t:1.2,right_direction:8},months:[]}};
it("shows the rank, its parts, the evidence tier and the forward check",()=>{
 const html=renderToStaticMarkup(<QualityRankCard data={{...base,row:{score:78,industry:"Pharmaceutical Products",signals:{profitability:0.9,value:0.5},raw:{pe:14.2,revenue_growth:0.12,trend_12_1:0.3,op_margin_on_assets:0.1}}}}/>);
 expect(html).toContain(">78</strong>");
 expect(html).toContain("Better than 78% of 1,950 profitable US companies");
 expect(html).toContain("P/E 14.2");expect(html).toContain("+12%");
 expect(html).toContain("Evidence: Supported by our data");
 expect(html).toContain("Not available");
 expect(html).toContain("beat the average stock in 8 of 11 months");
 expect(html).not.toMatch(/\bBUY\b|\bSELL\b/);
});
it("explains when a stock is not ranked",()=>{
 expect(renderToStaticMarkup(<QualityRankCard data={{...base,row:null,reason:"Loss-making over the last 12 months"}}/>)).toContain("Not ranked this month: loss-making over the last 12 months.");
});

it("distinguishes a verified zero from a missing diagnostic count and labels the skipped month",()=>{
 const render=(right_direction?:number)=>renderToStaticMarkup(<QualityRankCard data={{...base,
  signalLabels:{trend:"12-month price trend"},row:{score:50,industry:"Retail",signals:{trend:.7}},
  forward:{...base.forward,top20:{...base.forward.top20,right_direction}}}}/>);
 expect(render(0)).toContain("beat the average stock in 0 of 11 months");
 for(const count of [undefined,-1,0.5,12,NaN]){
  const html=render(count);
  expect(html).not.toContain("beat the average stock");
  expect(html).toContain("Monthly win count unavailable");
 }
 expect(render(8)).not.toContain("12-month price trend");
 expect(render(8)).toContain("11 months before the ranking month");
});

import {describe,it,expect} from "vitest";
import {whyView,type WhyEvidence} from "./why-view";
import {whyBottomLine} from "./why-bottom-line";
const answer="Move: measured [E1]\nReason: No verified reason found.";
const price=(change:string,period="Completed session 2026-12-18"):WhyEvidence=>({id:"E1",kind:"price",text:"Price: "+change+" "+period+"."});
const market=(name:string,change:string):WhyEvidence=>({id:name,kind:"market",text:"Market: "+name+" changed "+change+" over the same observed window."});
const ma=(n:number,direction:"above"|"below"|"at",value:number|null=100):WhyEvidence=>({id:"SMA "+n,kind:"technical",metric:"SMA "+n,value,unit:"USD",interpretation:"Price "+direction+" average",text:"Daily moving average"});
const volume=(value:number):WhyEvidence=>({id:"volume",kind:"technical",metric:"Relative volume (20d)",value,unit:"ratio",text:"Daily volume"});
const summarize=(evidence:WhyEvidence[],body=answer)=>whyBottomLine(whyView(body,evidence),evidence);
describe("plain-language bottom line",()=>{
 it("combines the move, measured market/sector comparison and different daily horizons",()=>{
  const result=summarize([price("+2.5%"),market("S&P 500 (SPY)","+1.1%"),market("Nasdaq-100 (QQQ)","+1.6%"),market("Semiconductors (SMH)","+0.5%"),market("Industry peer INTC","+3.0%"),ma(5,"above"),ma(10,"above"),ma(20,"above"),ma(50,"below"),ma(200,"below")]);
  expect(result).toBe("The stock rose 2.5% in the completed session, with no verified catalyst. It outperformed the S&P 500, the Nasdaq-100 and the semiconductor ETF. The latest daily close is above shorter-term averages but below longer-term averages.");
  expect(result.split(/\s+/).length).toBeGreaterThanOrEqual(35);
  expect(result.split(/\s+/).length).toBeLessThanOrEqual(50);
 });
 it("describes relative performance of a falling stock without treating it as bullish",()=>{
  const result=summarize([price("-2.5%","Regular session 2026-12-18 · delayed observation"),market("S&P 500 (SPY)","-3.0%"),market("Nasdaq-100 (QQQ)","-1.6%"),market("Semiconductors (SMH)","-2.5%"),ma(5,"below"),ma(10,"below"),ma(50,"above"),ma(200,"above"),volume(2)]);
  expect(result).toContain("fell 2.5% in the delayed window");
  expect(result).toContain("outperformed the S&P 500, underperformed the Nasdaq-100 and matched the semiconductor ETF at reported precision");
  expect(result).toContain("below shorter-term averages but above longer-term averages, with elevated daily volume");
 });
 it("does not confuse an eligible possible news catalyst with a proven cause",()=>{
  const e:WhyEvidence={id:"E2",kind:"news",cause:true,timing:"before",text:"News before the move"};
  expect(summarize([price("+1.1%"),e],"Move: measured [E1]\nReason: LIKELY - news fits [E2].")).toContain("possible but unconfirmed catalyst");
  expect(summarize([price("+1.1%"),{...e,timing:"after"}],"Move: measured [E1]\nReason: LIKELY - news fits [E2].")).toContain("no verified catalyst");
  expect(summarize([price("+1.1%"),e],"Move: measured [E1]\nReason: VERIFIED - news fits [E2].")).toContain("no verified catalyst");
 });
 it("reports missing coverage honestly, omits unavailable sector and refuses unmatched moves",()=>{
  expect(summarize([price("+1.1%"),market("S&P 500 (SPY)","+0.5%"),{id:"E2",kind:"note",text:"Market: Semiconductors (SMH) could not be measured for the same window."},ma(200,"above",null)])).toBe("The stock rose 1.1% in the completed session, with no verified catalyst. It outperformed the S&P 500. Daily technical direction is unavailable.");
  expect(summarize([market("S&P 500 (SPY)","+1.1%"),ma(20,"above")],"Move: +999% [E1]\nReason: No verified reason found.")).toBe("The move could not be measured, so its cause and relative performance remain unconfirmed. The latest daily close is above its 20-day average.");
  expect(summarize([price("-0.0%"),market("S&P 500 (SPY)","0.0%")])).toContain("was essentially flat");
  expect(summarize([price("+1.0%")])).toContain("Comparable market returns were unavailable");
 });
 it("keeps mixed or incomplete technical data distinct from a trend claim",()=>{
  expect(summarize([price("+1.0%"),ma(5,"above"),ma(10,"below"),ma(50,"above"),ma(200,"below")])).toContain("moving-average readings are mixed");
  expect(summarize([price("+1.0%"),{id:"h",kind:"technical",metric:"MACD histogram",value:-2,unit:"USD",text:"MACD histogram"}])).toContain("Daily MACD is below its signal line");
  expect(summarize([price("+1.0%"),{id:"a",kind:"technical",metric:"ADX (14)",value:40,unit:"index",text:"ADX"}])).toContain("strong trend, without indicating its direction");
 });
});

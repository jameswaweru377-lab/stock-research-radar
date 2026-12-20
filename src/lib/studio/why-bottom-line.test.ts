import {describe,it,expect} from "vitest";
import {whyView,type WhyEvidence} from "./why-view";
import {whyBottomLine} from "./why-bottom-line";
const answer="Move: measured [E1]\nReason: No verified reason found.";
const price=(change:string,period="Completed session 2026-12-18"):WhyEvidence=>({id:"E1",kind:"price",text:"Price: "+change+" "+period+"."});
const market=(name:string,change:string):WhyEvidence=>({id:name,kind:"market",text:"Market: "+name+" changed "+change+" over the same observed window."});
const ma=(n:number,direction:"above"|"below"|"at",value:number|null=100):WhyEvidence=>({id:"SMA "+n,kind:"technical",metric:"SMA "+n,value,unit:"USD",interpretation:"Price "+direction+" average",text:"Daily moving average"});
const volume=(value:number):WhyEvidence=>({id:"volume",kind:"technical",metric:"Relative volume (20d)",value,unit:"ratio",text:"Daily volume"});
const summarize=(evidence:WhyEvidence[],body=answer)=>whyBottomLine(whyView(body,evidence),evidence);
const reading=(metric:string,value:number):WhyEvidence=>({id:metric,kind:"technical",metric,value,unit:"index",text:"Daily reading"});
const news=(timing:WhyEvidence["timing"]="before"):WhyEvidence=>({id:"E2",kind:"news",cause:true,timing,text:'News 09:31 ET (Wire): "Company issues earnings guidance" - published BEFORE the move.'});
const check=(result:string)=>{expect(result.split(".").filter(Boolean)).toHaveLength(2);expect(result.split(/\s+/).length).toBeLessThanOrEqual(50);expect(result.replaceAll("S&P 500","S&P").replaceAll("Nasdaq-100","Nasdaq")).not.toMatch(/\d|%/);};
describe("natural evidence-based bottom line",()=>{
 it("leads with material relative performance and interprets mixed averages",()=>{
  const result=summarize([price("+2.5%"),market("S&P 500 (SPY)","+1.1%"),market("Nasdaq-100 (QQQ)","+1.5%"),market("Semiconductors (SMH)","+0.5%"),ma(5,"above"),ma(10,"above"),ma(20,"above"),ma(50,"below"),ma(200,"below")]);
  check(result);
  expect(result).toContain("outpaced both the broader market and chip-sector benchmark");
  expect(result).toContain("shorter-term strength");
  expect(result).toContain("below its longer-term averages");
  expect(result).not.toContain("Nasdaq");
 });
 it("leads with relevant news without inventing causation, even with a decline",()=>{
  const result=summarize([price("-2.5%"),news(),market("S&P 500 (SPY)","0.0%"),ma(5,"above"),ma(10,"above"),ma(50,"above"),ma(200,"above")],"Move: measured [E1]\nReason: LIKELY - earnings fit [E2].");
  check(result);
  expect(result.startsWith("Earnings-related news")).toBe(true);
  expect(result).toContain("impact remains unconfirmed");
  expect(result).toContain("broadly positive technical picture");
  const late=summarize([price("-2.5%"),news("after")],"Move: measured [E1]\nReason: LIKELY - earnings fit [E2].");
  expect(late).not.toContain("Earnings-related");
  expect(late).toContain("no verified evidence");
  expect(summarize([price("-2.5%"),news()],"Move: measured [E1]\nReason: VERIFIED - earnings fit [E2].")).not.toContain("Earnings-related");
 });
 it("does not equate outperformance with a positive return",()=>{
  const result=summarize([price("-2.5%"),market("S&P 500 (SPY)","-4.0%"),market("Nasdaq-100 (QQQ)","-1.0%"),ma(5,"below"),ma(10,"below"),ma(50,"above"),ma(200,"above")]);
  check(result);
  expect(result).toContain("beat the S&P 500 but lagged the Nasdaq-100");
  expect(result).toContain("sharp decline");
  expect(result).toContain("near-term weakness");
 });
 it("omits insignificant market differences and handles flat oversold readings without predicting stabilization",()=>{
  const result=summarize([price("-0.0%"),market("S&P 500 (SPY)","+0.1%"),market("Nasdaq-100 (QQQ)","-0.9%"),reading("RSI (14)",25),volume(0.4),ma(5,"below"),ma(10,"below"),ma(50,"below"),ma(200,"below")]);
  check(result);
  expect(result).toContain("little net price movement");
  expect(result).toContain("stretched to the downside");
  expect(result).toContain("does not show that a recovery has started");
  expect(result).toContain("lighter-than-usual volume");
  expect(result).not.toMatch(/market|Nasdaq|S&P|outpaced|lagged/);
 });
 it("refuses to infer a broad market or sector comparison from missing data",()=>{
  const result=summarize([price("+1.0%"),market("S&P 500 (SPY)","0.0%"),{id:"E3",kind:"note",text:"Market: Semiconductors could not be measured."},ma(200,"above",null)]);
  check(result);
  expect(result).toContain("outpaced the S&P 500");
  expect(result).not.toContain("broader market");
  expect(result).not.toContain("chip-sector");
  expect(result).toContain("not enough completed daily technical data");
  const missing=summarize([market("S&P 500 (SPY)","+1.1%"),ma(20,"above")],"Move: +999% [E1]\nReason: No verified reason found.");
  check(missing);
  expect(missing).toContain("price move could not be measured");
  expect(missing).not.toMatch(/outpaced|lagged|advance|decline/);
 });
 it("varies openings with the actual story and bounds all combinations",()=>{
  const cases=[[],[ma(5,"above"),ma(10,"above"),ma(50,"below"),ma(200,"below")],[ma(5,"below"),ma(10,"below"),ma(50,"above"),ma(200,"above")],[reading("RSI (14)",75),volume(2)],[reading("ADX (14)",40)],[reading("MACD histogram",-2)],[ma(5,"above"),ma(10,"below"),ma(50,"at"),ma(200,"below")]];
  const benchmarkCases=[[],[market("S&P 500 (SPY)","-3.0%"),market("Nasdaq-100 (QQQ)","-2.0%"),market("Semiconductors (SMH)","+2.0%")]];
  const openings=new Set<string>();
  for(const change of ["+2.5%","+0.5%","0.0%","-0.5%","-2.5%"])for(const tech of cases)for(const benchmarks of benchmarkCases)for(const candidate of [false,true]){
   const result=summarize([price(change),...benchmarks,...tech,...(candidate?[news()]:[])],candidate?"Move: measured [E1]\nReason: LIKELY - earnings fit [E2].":answer);
   check(result);
   openings.add(result.split(" ").slice(0,3).join(" "));
  }
  expect(openings.size).toBeGreaterThanOrEqual(6);
 });
});

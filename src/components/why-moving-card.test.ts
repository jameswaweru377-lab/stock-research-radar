import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {expect,it} from "vitest";
import {WhyMovingContent} from "./why-moving-card";
import {whyView,type WhyEvidence} from "../lib/studio/why-view";

const answer="Move: +2.5% Completed session. [E1]\nReason: No verified reason found.\nMissing: none";
const tech=(metric:string,value:number|null,unit:WhyEvidence["unit"]="USD",interpretation="Context"):WhyEvidence=>({id:metric,kind:"technical",metric,value,unit,interpretation,text:"Technical: "+metric+"; completed daily bars through 2026-12-18; Alpaca SIP.",source:"Alpaca SIP"});
const evidence:WhyEvidence[]=[
 {id:"E1",kind:"price",text:"Price: +2.5% Completed session 2026-12-18."},
 {id:"E2",kind:"market",text:"Market: Nasdaq-100 (QQQ) changed +1.6% over the same completed session."},
 {id:"E3",kind:"market",text:"Market: Industry peer TE changed -5.5% over the same completed session."},
 {id:"E4",kind:"market",text:"Market: S&P 500 (SPY) changed -0.0% over the same completed session."},
 {id:"E5",kind:"news",at:"2026-12-18T14:31:00Z",timing:"during",url:"https://example.com/story",text:'News 09:31 ET (Wire): "Company report" - published DURING the main move.'},
 {id:"E6",kind:"note",text:"Market: SMH could not be measured for the same window."},
 ...[5,10,20,50,200].map(n=>tech("SMA "+n,129,"USD","Price above average")),tech("EMA 20",141,"USD","Price below average"),
 tech("RSI (14)",46.08,"index","Neutral region"),tech("MACD (12,26)",-12.08),tech("MACD signal (9)",-14.28),tech("MACD histogram",2.2),
 tech("ADX (14)",41.32,"index"),tech("ATR (14)",9.45),tech("ATR %",6.69,"%"),tech("Relative volume (20d)",1.14,"ratio"),
];
const render=(data:WhyEvidence[],body=answer)=>renderToStaticMarkup(createElement(WhyMovingContent,{answer:{status:"ok",answer:body,by:"fallback",evidence:data}}));
it("renders the measured move from evidence, all technical readings, comparison directions and expandable evidence",()=>{
 const v=whyView(answer,evidence);
 expect(v.move).toMatchObject({change:"+2.5%",direction:"up"});
 expect(v.market.rows.map(r=>[r.name,r.direction])).toEqual([["Nasdaq-100 (QQQ)","up"],["Industry peer TE","down"],["S&P 500","flat"]]);
 expect(v.technicalGroups.map(g=>[g.label,g.items.length])).toEqual([["Moving averages",6],["Momentum",4],["Trend & volatility",4]]);
 expect(v.technicalGroups.flatMap(g=>g.items)).toHaveLength(14);
 const html=render(evidence);
 expect(html).toContain('data-direction="up"');
 expect(html).toContain("Bottom line");
 expect(html).toContain("outpaced the S&amp;P 500");
 expect(html).not.toContain("outperformed the Nasdaq-100 and the S&amp;P 500");
 expect(html).not.toContain("The market");
 expect(html).not.toContain("why2-market-rows");
 expect(html).toContain("No verified reason");
 expect(html).toContain("SMH could not be measured");
 expect(html).toContain("−$12.08");
 expect(html).toContain("1.14×");
 expect(html).toContain("Bullish");
 expect(html).toContain("Bearish");
 expect(html).toContain("Alpaca SIP");
 expect(html).toContain("During the move");
 expect(html).toContain('href="https://example.com/story"');
 expect(html).toContain("View all checked evidence");
 expect(html.match(/class="why2-reading"/g)).toHaveLength(14);
 expect(html).toContain("Technical: RSI (14)");
 expect(html).toContain("Luna&#x27;s answer was not used.");
});
it("does not derive an invented move from the AI answer or turn missing indicators into bullish labels",()=>{
 const missing=[tech("SMA 200",null),tech("Future metric",2,"index")];
 const v=whyView("Move: +999% [E1]\nReason: No verified reason found.",missing);
 expect(v.move.change).toBeNull();
 expect(v.move.direction).toBe("unknown");
 expect(v.market.rows).toEqual([]);
 expect(v.technicalGroups.map(g=>g.label)).toEqual(["Moving averages","Other technical readings"]);
 expect(v.technical[0].tag.label).toBe("Unavailable");
 const html=render(missing,"Move: the last hour could not be measured.\nReason: No verified reason found.");
 expect(html).toContain("Not measured");
 expect(html).toContain("Unavailable");
 expect(html).toContain("The price move could not be measured, so there is no reliable basis for attributing it or comparing its performance");
});
it("colors measured falling and flat prices correctly",()=>{
 for(const [change,direction] of [["-2.5%","down"],["0.0%","flat"]] as const){
  const data:WhyEvidence[]=[{id:"E1",kind:"price",text:"Price: "+change+" Completed session."}];
  expect(whyView(answer,data).move).toMatchObject({change,direction});
 }
 expect(whyView("Move: the last hour could not be measured.",evidence).move.change).toBeNull();
});

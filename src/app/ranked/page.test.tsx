import {renderToStaticMarkup} from "react-dom/server";
import {expect,it,vi} from "vitest";
import {ewomList,type EwomFile} from "../../../workers/market-listings/ewom";
import RankedPage from "./page";
import {RankedTrackCard} from "../../components/ranked-track-card";
import {rollTrack,startTrack,trackTotals,withMonthToDate} from "../../lib/market/ranked-track";
import {readQualityList,readStrongRising} from "../../lib/market/listing-snapshot.server";
import {orderStrongRising,type StrongRisingCandidate} from "../../lib/market/strong-rising";

vi.mock("../../lib/market/listing-snapshot.server",()=>({
 readQualityList:vi.fn(),readStrongRising:vi.fn(),readRankedTrack:async()=>null,readMomentumLeaders:async()=>null,
}));
vi.mock("../../components/watchlist-button",()=>({WatchlistButton:()=>null}));
vi.mock("../../components/currency",()=>({CurrencyAmount:()=>null}));
vi.mock("../../components/ranked-controls",()=>({RankedControls:()=>null}));
vi.mock("../../components/ranked-compare",()=>({CompareTick:()=>null,CompareTray:()=>null}));

it("renders only genuine top selections and still lets the reader browse the overflow",async()=>{
 const row={score:80,industry:"Retail",signals:{},cap:2e9};
 const file:EwomFile={version:2,asof:"2026-11-30",month:"2026-11",generatedAt:"",stocks:3,tier:"",test:{},signalLabels:{},forward:{},
  selectedTop:["ZZZ"],previousTop:{month:"2026-10",asof:"2026-10-30",symbols:["BBB"]},order:["ZZZ","AAA","BBB"],scoreOrder:["ZZZ","AAA","BBB"],
  rows:{AAA:row,ZZZ:row,BBB:row}};
 vi.mocked(readQualityList).mockResolvedValue(ewomList(file,null));
 const html=renderToStaticMarkup(await RankedPage({searchParams:Promise.resolve({view:"companies"})}));
 const podium=html.split('class="rk-podium"')[1].split("</ol>")[0];
 expect(podium).toContain("/stocks/ZZZ");
 expect(podium).not.toContain("/stocks/AAA");
 expect(html).toContain("19 slots are unfilled");
 const changes=html.split('aria-labelledby="rk-changes-title"')[1].split("</section>")[0];
 expect(changes).toContain("What changed in the top 20");
 expect(changes).toContain("Both months use the same industry cap");
 expect(changes).toContain("/stocks/ZZZ");
 expect(changes).toContain("/stocks/BBB");
 expect(changes).not.toContain("/stocks/AAA");
 expect(changes).toContain("Browse rank 3rd");
 const table=html.split("<tbody>")[1].split("</tbody>")[0];
 expect(table.indexOf("/stocks/ZZZ")).toBeLessThan(table.indexOf("/stocks/AAA"));
 expect(table).toContain("/stocks/BBB");
 expect(table.match(/In the diversified top selection/g)).toHaveLength(1);
});

it("renders Strong and rising in the worker's exact order despite rounded ties",async()=>{
 const row=(symbol:string,x:number):StrongRisingCandidate=>({symbol,name:symbol,sector:null,price:10,change1d:0,marketCap:1e9,r1:x,r3:x,r6:x,r12:x,fromHigh:0,biggestDrop:0,revenueGrowth:x,profitGrowth:x,sparkline:[]});
 const data=Array.from({length:301},(_,i)=>row("X"+i,i));
 const rows=orderStrongRising([...data,row("AAA",299.1),row("ZZZ",299.2)]);
 vi.mocked(readStrongRising).mockResolvedValue({version:1,session:"2026-12-18",generatedAt:"",evaluated:rows.length,passed:rows.length,source:"fixture",rows:rows.slice(0,3),tiny:[]});
 const html=renderToStaticMarkup(await RankedPage({searchParams:Promise.resolve({view:"strong"})}));
 expect(html.indexOf("/stocks/ZZZ")).toBeGreaterThan(-1);
 expect(html.indexOf("/stocks/ZZZ")).toBeLessThan(html.indexOf("/stocks/AAA"));
});

it("keeps legacy monthly changes visible and labels them as historical",async()=>{
 const row={score:80,industry:"Retail",signals:{},cap:2e9};
 const file:EwomFile={version:2,asof:"2026-11-30",month:"2026-11",generatedAt:"",stocks:2,tier:"",test:{},signalLabels:{},forward:{},
  previousTop:{month:"2026-10",asof:"2026-10-30",symbols:["AAA"]},order:["ZZZ"],rows:{AAA:row,ZZZ:row}};
 vi.mocked(readQualityList).mockResolvedValue(ewomList(file,null));
 const html=renderToStaticMarkup(await RankedPage({searchParams:Promise.resolve({view:"companies"})}));
 expect(html).toContain("earlier monthly ranking");
 expect(html).toContain("were not adjusted for stock splits");
 expect(html).not.toContain("The top selection has at most");
 const changes=html.split('aria-labelledby="rk-changes-title"')[1].split("</section>")[0];
 expect(changes).toContain("Historical top 20 changes");
 expect(changes).toContain("Earlier ranking rules");
 expect(changes).toContain("/stocks/ZZZ");
 expect(changes).toContain("/stocks/AAA");
 expect(html).not.toContain("What changed in the top 20");
 expect(html).toContain("/stocks/ZZZ");
});

it("shows the unavailable return and explains why combined returns are withheld",()=>{
 const track=withMonthToDate(startTrack("2026-11-30",["AAA"],{AAA:100},500,{},"now",{selectedTop:["AAA"],industryKeys:{AAA:"A"}}),
  {AAA:null},520,"2026-12-11");
 const html=renderToStaticMarkup(<RankedTrackCard view={{track,totals:trackTotals(track)}}/>);
 expect(html.match(/Unavailable/g)).toHaveLength(3);
 expect(html).toContain("one portfolio or S&amp;P 500 mark is missing");
});

it("explains available Ranked score parts and links straight to the company's Financials",async()=>{
 const row={score:97.5,industry:"Electronics",cap:5e9,signals:{profitability:0.96,value:0.87,trend:0.97,shares:0.88},raw:{pe:7.2,trend_12_1:1.18,revenue_growth:null,op_margin_on_assets:0.12}};
 const file:EwomFile={version:2,asof:"2026-11-30",month:"2026-11",generatedAt:"",stocks:1,tier:"",test:{},signalLabels:{},forward:{},
  order:["NVDA"],selectedTop:["NVDA"],scoreOrder:["NVDA"],rows:{NVDA:row}};
 vi.mocked(readQualityList).mockResolvedValue(ewomList(file,null));
 const html=renderToStaticMarkup(await RankedPage({searchParams:Promise.resolve({view:"companies"})}));
 const table=html.split("<tbody>")[1].split("</tbody>")[0];
 expect(table).toContain("Why it ranks here: NVDA");
 expect(table).toContain("rk-why-compact");
 expect(table).toContain("rk-why-wide");
 expect(table).toContain('popoverTarget="rk-why-NVDA-wide"');
 expect(table).toContain('popoverTarget="rk-why-NVDA-compact"');
 expect(table).toContain('id="rk-why-NVDA-wide" popover="auto"');
 expect(table).toContain('id="rk-why-NVDA-compact" popover="auto"');
 expect(table).toContain('popoverTargetAction="hide"');
 expect(table).not.toContain('<details class="rk-why');
 expect(table).toContain("Its share price rose 118% over the 11 months before the ranking month, after adjusting for dividends and splits.");
 expect(table).toContain("The business earned more from its assets than most companies in the comparison.");
 expect(table).toContain("At the ranking date, its share price was 7.2 times its annual earnings per share.");
 expect(table).not.toContain("What held it back");
 expect(table).toContain("Sales growth was not available for this ranking.");
 expect(table).toContain('href="/stocks/NVDA?tab=financials#company-research"');
 expect(table).toContain(">97.5</span>");
});

it("does not invent a weakness for tied or missing score parts",async()=>{
 const row={score:50,industry:"Retail",cap:5e9,signals:{profitability:0.5,value:0.5}};
 const file:EwomFile={version:2,asof:"2026-11-30",month:"2026-11",generatedAt:"",stocks:2,tier:"",test:{},signalLabels:{},forward:{},
  order:["AAA","BBB"],selectedTop:["AAA","BBB"],scoreOrder:["AAA","BBB"],rows:{AAA:row,BBB:{...row,signals:{}}}};
 vi.mocked(readQualityList).mockResolvedValue(ewomList(file,null));
 const html=renderToStaticMarkup(await RankedPage({searchParams:Promise.resolve({view:"companies"})}));
 const table=html.split("<tbody>")[1].split("</tbody>")[0];
 expect(table).toContain("None of the available measures stood out as especially strong or weak.");
 expect(table).toContain("There is not enough data to explain this ranking.");
 expect(table).not.toContain("Weaker score part:");
});

it("describes different evidence without treating a missing sales figure as a decline",async()=>{
 const raw={pe:30,trend_12_1:-0.2,revenue_growth:0.23,op_margin_on_assets:null};
 const row={score:68,industry:"Retail",cap:7e9,signals:{profitability:0.41,value:0.55,growth:0.94,trend:0.19,shares:0.51},raw};
 const file:EwomFile={version:2,asof:"2026-11-30",month:"2026-11",generatedAt:"",stocks:1,tier:"",test:{},signalLabels:{},forward:{},
  order:["GRO"],selectedTop:["GRO"],scoreOrder:["GRO"],rows:{GRO:row}};
 vi.mocked(readQualityList).mockResolvedValue(ewomList(file,null));
 const html=renderToStaticMarkup(await RankedPage({searchParams:Promise.resolve({view:"companies"})}));
 const table=html.split("<tbody>")[1].split("</tbody>")[0];
 expect(table).toContain("Sales grew 23% compared with the previous 12 months.");
 expect(table).toContain("What held it back");
 expect(table).toContain("Its share price fell 20% over the 11 months before the ranking month, after adjusting for dividends and splits.");
 expect(table).not.toContain("Sales growth was not available");
});

it("names the record as recorded holdings, marks retained and new positions, and says what produced it",()=>{
 const sel={selectedTop:["AAA"],industryKeys:{AAA:"A",BBB:"B",CCC:"C"}};
 const first=startTrack("2026-10-30",["AAA","BBB"],{AAA:100,BBB:100},500,{},"now",sel);
 const rolled=rollTrack(first,"2026-11-30",["CCC","AAA","BBB"],{AAA:110,BBB:110},510,{},"now",
  {...sel,source:{asof:"2026-11-30",generatedAt:"2026-12-19T07:55:00+00:00",code:"99be6ab",publishedAt:null}});
 const html=renderToStaticMarkup(<RankedTrackCard view={{track:rolled,totals:trackTotals(rolled)}}/>);
 expect(html).not.toContain("How the top 20 is doing");
 expect(html).toContain("Practice portfolio");
 expect(html).toContain("AAA (retained)");
 expect(html).toContain("CCC (new)");
 expect(html).toContain("Data through 30 Nov 2026");
 expect(html).toContain("Publication time not recorded");
 expect(html).toContain("built 19 Dec 2026, 07:55 UTC");
 expect(html).toContain("99be6ab");
 expect(html).toContain("retrospective comparison");
 expect(html).toContain("SPY (no costs)");
 expect(html).toContain("can differ from the Top selection");
 const legacy=renderToStaticMarkup(<RankedTrackCard view={{track:first,totals:trackTotals(first)}}/>);
 expect(legacy).toContain("does not say which ranking file");
});

it("calls the ranking date the data date, not the update date",async()=>{
 const row={score:80,industry:"Retail",signals:{},cap:2e9};
 const file:EwomFile={version:2,asof:"2026-11-30",month:"2026-11",generatedAt:"2026-12-19T07:55:00+00:00",stocks:1,tier:"",test:{},signalLabels:{},forward:{},
  order:["AAA"],selectedTop:["AAA"],rows:{AAA:row}};
 vi.mocked(readQualityList).mockResolvedValue(ewomList(file,null));
 const html=renderToStaticMarkup(await RankedPage({searchParams:Promise.resolve({view:"companies"})}));
 expect(html).toContain("Data through 30 Nov 2026.");
 expect(html).toContain("Publication time not recorded (built 19 Dec 2026, 07:55 UTC).");
 expect(html).not.toContain("Updated 30 Nov 2026");
});

it("discloses the actual comparison sizes and the constraints on the top-40 buffer",async()=>{
 const file:EwomFile={version:2,asof:"2026-11-30",month:"2026-11",generatedAt:"",stocks:1,tier:"",test:{},signalLabels:{},forward:{},
  selectedTop:["AAA"],order:["AAA"],scoreOrder:["AAA"],rows:{AAA:{score:80,industry:"Retail",signals:{growth:.75,value:.9,trend:.5},cap:2e9,
   cohorts:{growth:{scope:"market",n:9,fallback:true},value:{scope:"industry",n:5,fallback:false}}}}};
 vi.mocked(readQualityList).mockResolvedValue(ewomList(file,null));
 const html=renderToStaticMarkup(await RankedPage({searchParams:Promise.resolve({view:"companies"})}));
 const table=html.split("<tbody>")[1].split("</tbody>")[0];
 expect(table).toContain("Growth compared with 9 across the market (industry fallback)");
 expect(table).toContain("Value compared with 5 in the industry");
 expect(table).toContain("Trend comparison group unavailable");
 expect(html).not.toContain("Swap a stock only");
 expect(html).toContain("eligible top-40 holdings");
 expect(html).toContain("three slots per known industry");
});

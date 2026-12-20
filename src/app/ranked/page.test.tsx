import {renderToStaticMarkup} from "react-dom/server";
import {expect,it,vi} from "vitest";
import {ewomList,type EwomFile} from "../../../workers/market-listings/ewom";
import RankedPage from "./page";
import {RankedTrackCard} from "../../components/ranked-track-card";
import {startTrack,trackTotals,withMonthToDate} from "../../lib/market/ranked-track";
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
 const row={score:97.5,industry:"Electronics",cap:5e9,signals:{profitability:0.94,growth:0.32,value:0.82,trend:0.64}};
 const file:EwomFile={version:2,asof:"2026-11-30",month:"2026-11",generatedAt:"",stocks:1,tier:"",test:{},signalLabels:{},forward:{},
  order:["NVDA"],selectedTop:["NVDA"],scoreOrder:["NVDA"],rows:{NVDA:row}};
 vi.mocked(readQualityList).mockResolvedValue(ewomList(file,null));
 const html=renderToStaticMarkup(await RankedPage({searchParams:Promise.resolve({view:"companies"})}));
 const table=html.split("<tbody>")[1].split("</tbody>")[0];
 expect(table).toContain("Why it ranks here: NVDA");
 expect(table).toContain("rk-why-compact");
 expect(table).toContain("rk-why-wide");
 expect(table).toContain("Strongest score part: profit relative to assets.");
 expect(table).toContain("Weaker score part: revenue growth.");
 expect(table).toContain("4 of 5 score parts available");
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
 expect(table).toContain("Available score parts are tied.");
 expect(table).toContain("Score breakdown unavailable for this snapshot.");
 expect(table).not.toContain("Weaker score part:");
});

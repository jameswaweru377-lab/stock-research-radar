import {describe,expect,it} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {useRadarChartSeries} from "./use-radar-chart-series";
import type {ChartBar} from "../lib/market/chart-intervals";
import type {FormingMinute} from "../lib/market/forming-minute";
import type {Replay} from "./chart-replay";

const bars:ChartBar[]=Array.from({length:21},(_,i)=>({
 timestamp:new Date(Date.UTC(2026,0,5,15,i)).toISOString(),
 open:100+i,high:102+i,low:99+i,close:101+i,volume:1000
}));
const now=Date.parse(bars[20].timestamp)+30_000;
const forming:FormingMinute={bar:{...bars[20],high:1000,close:1000},asOf:now,kind:"trade"};

function Probe({replay=null}:{replay?:Replay|null}){
 const series=useRadarChartSeries({symbol:"NVDA",interval:"1m",historyBars:bars,fullWorkspace:true,embedded:false,replay,stairs:false,joinOn:false,mode:"candles",stock:true,now,priceOnly:false,selected:[],htfChosen:null,forming});
 return <div>{series.renderedVisual.at(-1)?.close}|{series.rawStudies.sma20.at(-1)}|{series.renderedVisual.length}</div>;
}
describe("chart series pipeline",()=>{
 it("renders the forming minute without using it for completed studies",()=>{
  expect(renderToStaticMarkup(<Probe/>)).toBe("<div>1000|110.5|21</div>");
 });
 it("isolates the historical replay from the live forming minute",()=>{
  expect(renderToStaticMarkup(<Probe replay={{bars,position:20,playing:false}}/>)).toBe("<div>120|110.5|20</div>");
 });
});

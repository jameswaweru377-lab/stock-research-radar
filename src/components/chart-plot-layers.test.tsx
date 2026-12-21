import {describe,expect,it} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import type {ChartBar} from "../lib/market/chart-intervals";
import {ChartPriceSeries,ChartMomentumPane,ChartVolumePane,ChartIndicatorPanes,linePath} from "./chart-plot-layers";

const bars:ChartBar[]=[
 {timestamp:"2026-12-18T15:00:00Z",open:100,high:105,low:98,close:104,volume:100},
 {timestamp:"2026-12-18T15:01:00Z",open:104,high:109,low:102,close:108,volume:200},
 {timestamp:"2026-12-18T15:02:00Z",open:108,high:110,low:103,close:106,volume:0}
];
const x=(i:number)=>10+i*10;
const y=(n:number)=>200-n;
const extended=(bar:ChartBar)=>bar.timestamp===bars[2].timestamp;
const tone=(bar:ChartBar)=>bar.close>=bar.open?"green":"red";
const base={visual:bars,visible:bars,fastInterval:false,extended,tone,x,y,stairs:false,candleWidth:6,priceBottom:150,id:"plot"};

describe("chart SVG layers",()=>{
 it("retains visual candle coordinates and extended-session OHLC bars",()=>{
  const visual=[{...bars[0],close:102},...bars.slice(1)];
  const candles=renderToStaticMarkup(<svg><ChartPriceSeries {...base} visual={visual} mode="candles"/></svg>);
  expect(candles).toContain('<rect x="7" y="98" width="6" height="2"');
  expect(candles).toContain('data-session="extended"');
  const heikin=renderToStaticMarkup(<svg><ChartPriceSeries {...base} visual={visual} mode="heikin"/></svg>);
  expect(heikin).toBe(candles);
  const ohlc=renderToStaticMarkup(<svg><ChartPriceSeries {...base} mode="bars"/></svg>);
  expect(ohlc).toContain('M10 95 V102 M7 100 H10 M10 96 H13');
  expect(ohlc).toContain('data-session="extended"');
 });
 it("keeps regular and extended area paths separate, based on source closes",()=>{
  const html=renderToStaticMarkup(<svg><ChartPriceSeries {...base} visual={[{...bars[0],close:999},...bars.slice(1)]} mode="area"/></svg>);
  expect(html).toContain('points="10,96 20,92"');
  expect(html).toContain('points="20,92 30,94"');
  expect(html).toContain('fill="url(#plotarea)"');
  expect(html).toContain('fill="#8793a4"');
  expect(html).not.toContain("10,-799");
 });
 it("breaks study paths across missing observations",()=>{
  expect(linePath([1,null,3,4],0,4,x,y)).toBe("M10 199  M30 197 L40 196");
 });
 it("retains missing-momentum messaging and partial-volume provenance",()=>{
  const momentum=renderToStaticMarkup(<svg><ChartMomentumPane visible={bars} histogram={[]} rawHistogram={[]} studyIndices={[-1,-1,-1]} studyStart={0} tall={false} stepsHeight={100} width={300} left={0} right={300} step={10} x={x}/></svg>);
  expect(momentum).toContain("Momentum needs 34 finished candles");
  const volume=renderToStaticMarkup(<svg><ChartVolumePane visible={bars} stairs volumeVisible volumePane={100} priceBottom={150} volumeBottom={250} lateAt={1} tall={false} width={300} height={300} left={0} right={300} rsiOn={false} macdOn={false} id="plot" step={10} candleWidth={6} fastInterval={false} x={x} tone={tone}/></svg>);
  expect(volume).toContain('fill="url(#plotlate)"');
  expect(volume).toContain("The full count arrives about 15 minutes later.");
 });
 it("renders only the selected secondary studies and leaves missing histogram values blank",()=>{
  const props={studies:{rsi:[40,null,60],macd:{line:[null,0,1],signal:[null,0,.5],histogram:[null,0,.5]}},studyStart:0,studyEnd:3,rsiTop:180,macdTop:240,rsiHeight:60,macdHeight:60,left:0,right:300,candleWidth:6,up:"green",down:"red",x};
  const rsi=renderToStaticMarkup(<svg><ChartIndicatorPanes {...props} rsiOn macdOn={false}/></svg>);
  expect(rsi).toContain("RSI 14");
  expect(rsi).not.toContain("MACD 12");
  const macd=renderToStaticMarkup(<svg><ChartIndicatorPanes {...props} rsiOn={false} macdOn/></svg>);
  expect(macd).toContain("MACD 12, 26, 9");
  expect(macd.match(/<rect /g)).toHaveLength(2);
  expect(macd).not.toContain("RSI 14");
 });
});

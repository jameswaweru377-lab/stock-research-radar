import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ChartObservation, StockPriceChart } from "./stock-price-chart";
import type { PerformanceEvidence } from "@/lib/studio/types";

const bars=[
  {date:"2025-11-26",open:98,high:102,low:96,close:100,volume:200},
  {date:"2025-11-28",open:101,high:108,low:100,close:105,volume:320},
];
const points=bars.map(({date,close})=>({date,close}));
const evidence={symbol:"AAPL",status:"partial",latestClose:105,source:"Alpaca IEX daily",asOf:"2025-11-28",points,chartBars:bars,returns:{"1d":5,"1w":null,"1m":null,"3m":null,"6m":null,"1y":null},yearToDate:null} as PerformanceEvidence;

describe("chart-first UI",()=>{
  it("renders observed line and volume, all periods, controls, and provenance",()=>{
    const html=renderToStaticMarkup(<StockPriceChart symbol="AAPL" reading={{evidence,status:"done"}}/>);
    expect(html).toContain("<polyline");
    expect(html).toContain("IEX volume");
    expect(html).toContain("+5.00%");
    expect(html).toContain("Year to date: Unavailable");
    expect(html).toContain("Expand chart");
    expect(html).toContain("not intraday or a live quote");
    expect(html).toContain("Partial history");
  });
  it("renders true candlesticks with volume and a labelled chart",()=>{
    const html=renderToStaticMarkup(<ChartObservation points={points} candles={bars} symbol="AAPL" period="1d" mode="candles" expanded={false}/>);
    expect(html).toContain("candlestick chart");
    expect(html).toContain("Inspect daily observations");
    expect(html).toContain('type="range"');
    expect(html).toContain("Tap or hover to inspect");
    expect(html.match(/<rect/g)).toHaveLength(4);
    expect(html).not.toContain("<polyline");
  });
  it("marks a split inside the drawn period and names it",()=>{
    const html=renderToStaticMarkup(<ChartObservation points={points} candles={bars} symbol="AAPL" period="1m" mode="line" expanded={false} splits={[{date:"2025-11-28",kind:"forward",newRate:10,oldRate:1,label:"10-for-1 split"},{date:"2020-01-02",kind:"reverse",newRate:1,oldRate:10,label:"1-for-10 reverse split"}]}/>);
    expect(html).toContain('data-split-marker="forward"');
    expect(html).toContain("10-for-1 split");
    expect(html).not.toContain("1-for-10 reverse split");
  });
  it("says past prices are adjusted for splits",()=>{
    const html=renderToStaticMarkup(<StockPriceChart symbol="AAPL" reading={{evidence,status:"done"}}/>);
    expect(html).toContain("Past prices adjusted for splits.");
  });
  it("does not generate a chart or enable candles without evidence",()=>{
    const html=renderToStaticMarkup(<StockPriceChart symbol="AAPL" reading={{evidence:null,status:"error"}}/>);
    expect(html).toContain("No estimated chart is shown");
    expect(html).toContain("Verified OHLC bars unavailable");
    expect(html).not.toContain("<polyline");
    expect(html).not.toContain("+5.00%");
    const line=renderToStaticMarkup(<StockPriceChart symbol="AAPL" reading={{evidence:{...evidence,chartBars:undefined},status:"done"}}/>);
    expect(line).toContain("<polyline");
    expect(line).toContain("Verified OHLC bars unavailable");
  });
});

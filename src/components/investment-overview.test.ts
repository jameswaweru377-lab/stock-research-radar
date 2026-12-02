import {describe,it,expect} from "vitest";
import {portfolioHistoryInRange} from "./portfolio-overview-controls";
import {investmentHistory} from "./investment-overview";
describe("actual investment history",()=>{
 it("only charts recorded values in one currency, sorted and deduplicated",()=>{
 const row=(date:string,value:number|null,currency:string)=>({retrieved_at_utc:date,portfolio_value:value,currency});
 const rows=[row("2026-11-29T10:00:00Z",120,"KES"),row("2026-11-28T10:00:00Z",100,"KES"),row("2026-11-29T10:00:00Z",125,"KES"),row("2026-11-30",null,"KES"),row("2026-11-30",99,"USD"),row("invalid",5,"KES")];
 expect(investmentHistory(rows,"KES")).toEqual([{date:"2026-11-28T10:00:00.000Z",value:100},{date:"2026-11-29T10:00:00.000Z",value:125}]);
 });
});

import { currentHoldingsChart, investmentDisplaySeries } from "./investment-overview";
import type { AlpacaQuote } from "../lib/market/alpaca";
const holdings=[{ticker:"AAPL",shares_displayed:2},{ticker:"MSFT",shares_displayed:0.5}];
const quote=(symbol:string,price:number,previousClose:number,asOf="2026-11-30T15:20:00Z"):AlpacaQuote=>({symbol,price,previousClose,asOf,previousCloseAsOf:"2026-11-27T05:00:00Z",changePercent:null});
const quotes={AAPL:quote("AAPL",110,100),MSFT:quote("MSFT",220,200)};
it("creates a dated current-holdings comparison only from complete sourced observations",()=>{
 const series=currentHoldingsChart(holdings,quotes);
 expect(series).toEqual([{date:"2026-11-27T05:00:00.000Z",value:300},{date:"2026-11-30T15:20:00.000Z",value:330}]);
 expect(currentHoldingsChart(holdings,{AAPL:quotes.AAPL})).toEqual([]);
 expect(currentHoldingsChart(holdings,{...quotes,MSFT:{...quotes.MSFT,previousCloseAsOf:null}})).toEqual([]);
 expect(currentHoldingsChart(holdings,{...quotes,MSFT:{...quotes.MSFT,asOf:"2026-11-27T15:20:00Z"}})).toEqual([]);
});
it("uses the current-holdings estimate when actual history is too short and never mixes sources",()=>{
 const history=[{date:"2026-11-29T07:37:00Z",value:5000}];
 const comparison=currentHoldingsChart(holdings,quotes);
 expect(investmentDisplaySeries(history,comparison,"all")).toEqual({kind:"estimate",points:comparison});
 const recorded=[{date:"2026-11-28T07:37:00Z",value:4850},...history];
 expect(investmentDisplaySeries(recorded,comparison,"all")).toEqual({kind:"recorded",points:recorded});
});

it("filters recorded chart windows relative to the latest available observation", () => {
  const history = [
    { date: "2026-10-20T15:00:00Z", value: 100 },
    { date: "2026-11-25T15:00:00Z", value: 110 },
    { date: "2026-11-30T15:00:00Z", value: 120 },
  ];
  expect(portfolioHistoryInRange(history, "1d")).toEqual(history.slice(-1));
  expect(portfolioHistoryInRange(history, "1w")).toEqual(history.slice(-2));
  expect(portfolioHistoryInRange(history, "all")).toEqual(history);
});

import { splitInvestmentTilesIntoRows } from "./investment-overview";
it("keeps the investment heatmap to exactly two balanced rows",()=>{
 const rows=splitInvestmentTilesIntoRows(Array.from({length:16},(_,index)=>index));
 expect(rows).toHaveLength(2);
 expect(rows.map(row=>row.length)).toEqual([8,8]);
 expect(rows.flat().sort((x,y)=>x-y)).toEqual(Array.from({length:16},(_,index)=>index));
});

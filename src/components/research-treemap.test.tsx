import {describe,it,expect} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {MarketHeatmap,ResearchTreemap} from "./market-heatmap";
import type {CompanyResearch} from "../lib/studio/types";
const ranked=Array.from({length:8},(_,i)=>({symbol:"X"+i,name:"Company "+i,status:"researched",score:95-i,performance:{status:"ok",returns:{"1d":8}}}) as CompanyResearch);
const quote={price:98,previousClose:100,changePercent:-2,asOf:"2026-11-30T16:00:00Z",previousCloseAsOf:"2026-11-27T05:00:00Z"};
describe("research shortlist heatmap",()=>{
 it("shows every ranked company and today's quote instead of a completed return",()=>{
  const markup=renderToStaticMarkup(<ResearchTreemap companies={ranked} ranked={ranked} benchmark={null} quotes={{X0:quote}}/>);
  expect(markup).toContain("8 ranked");
  for(const row of ranked)expect(markup).toContain('href="/stocks/'+row.symbol+'"');
  expect(markup).toContain("-2.00%");
  expect(markup).not.toContain("+8.00%");
  expect(markup).toContain("Latest");
  expect(markup).toContain("Unavailable");
 });
});

it("uses only today's quotes for the tracked-stock market pulse",()=>{
 const markup=renderToStaticMarkup(<MarketHeatmap companies={ranked} quotes={{X0:quote}}/>);
 expect(markup).toContain("1 of 8 tracked");
 expect(markup).toContain("-2.00%");
 expect(markup).not.toContain("+8.00%");
});

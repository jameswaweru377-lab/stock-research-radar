import {describe,it,expect} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {MarketListingsView} from "./market-listings";
const rows=[{symbol:"EXEL",name:"Exelixis",exchange:"Nasdaq",cik:"0000939767"},{symbol:"NVDA",name:"NVIDIA",exchange:"Nasdaq",cik:"0001045810"}];
describe("live market browse",()=>{
 it("renders today's source timestamp and a paper trade link for every row, with no completed return substituted",()=>{
  const html=renderToStaticMarkup(<MarketListingsView rows={rows} page={1} pages={2} total={32} query="" quotes={{EXEL:{price:66.55,previousClose:67.62,changePercent:-1.58237,asOf:"2026-11-30T16:40:22Z",previousCloseAsOf:"2026-11-27T05:00:00Z"}}}/>);
  expect(html).toContain("Latest market data");
  expect(html).toContain("Change unavailable");
  expect(html).toContain("—");
  expect(html).toContain('href="/portfolio?symbol=EXEL"');
  expect(html).toContain('href="/portfolio?symbol=NVDA"');
  expect(html).toContain("32");
 });
});

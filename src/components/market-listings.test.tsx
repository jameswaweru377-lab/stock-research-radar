import {describe,it,expect} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {MarketListingsView} from "./market-listings";
const rows=[{symbol:"EXEL",name:"Exelixis",exchange:"Nasdaq",cik:"0000939767"},{symbol:"NVDA",name:"NVIDIA",exchange:"Nasdaq",cik:"0001045810"}];
describe("live market browse",()=>{
 it("renders today's source timestamp and an overview link and explicit chart shortcut for every row, with no completed return substituted",()=>{
  const html=renderToStaticMarkup(<MarketListingsView rows={rows} page={1} pages={2} total={32} query="" quotes={{EXEL:{price:66.55,previousClose:67.62,changePercent:-1.58237,asOf:"2026-11-30T16:40:22Z",previousCloseAsOf:"2026-11-27T05:00:00Z"}}}/>);
  expect(html).toContain("US market listings");
  expect(html).toContain("Change unavailable");
  expect(html).toContain("Unavailable");
  expect(html).toContain('href="/stocks/EXEL"');
  expect(html).toContain('href="/chart/EXEL"');
  expect(html).toContain('href="/stocks/NVDA"');
  expect(html).toContain('href="/chart/NVDA"');
  expect(html).toContain("32");
 });
});

it("renders completed-session metrics beside a compact full chart shortcut",()=>{
 const html=renderToStaticMarkup(<MarketListingsView rows={[{...rows[0],sector:"Healthcare",marketCap:3000000,session:{
  date:"2026-12-04",close:42.1,change:2.3,volume:45000,relativeVolume:1.2,sparkline:[0,1,0.5,2,2.3],
 }}]} page={1} pages={1} total={1} query="" sessionOpen={false} quotes={{}}/>);
 expect(html).toContain("Completed session · 2026-12-04");
 expect(html).not.toContain("Last session · 2026-12-04");
 expect(html).toContain("+2.30%");
 expect(html).toContain("45K");
 expect(html).toContain("1.20×");
 expect(html).toContain('title="Exelixis"');
 expect(html).toContain('aria-label="Full chart EXEL"');
 expect(html).toContain("five completed sessions");
});

it("renders real catalog filters and preserves them in sort and page links",()=>{
 const html=renderToStaticMarkup(<MarketListingsView rows={[{...rows[0],session:{date:"2026-12-04",close:42,change:2,volume:45000,relativeVolume:1.2}}]} page={1} pages={2} total={31} query="" sessionOpen={false} snapshotOnly filters={{kind:"stocks",sector:"Healthcare",cap:"large"}} sectors={["Healthcare","Technology"]} quotes={{}}/>);
 expect(html).toContain('aria-label="Sector"');
 expect(html).toContain('aria-label="Market cap (USD)"');
 expect(html).toContain('kind=stocks&amp;sector=Healthcare&amp;cap=large');
 expect(html).toContain('>Logo</th>');
 expect(html).not.toContain('>Name</th>');
 expect(html).toContain('aria-label="Trading session"');
 expect(html).toContain('aria-label="After-hours"');
});

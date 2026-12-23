import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { CheapFile, CheapRow } from "../lib/market/cheap-stocks";
import { CheapStocks, cheapStockPage } from "./cheap-stocks";
import * as cheap from "./cheap-stocks";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: import("react").ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("./company-logo", () => ({ CompanyLogo: () => null }));
vi.mock("./watchlist-button", () => ({ WatchlistButton: ({ symbol }: { symbol: string }) => <button>Add {symbol} to watchlist</button> }));

const first = {
  symbol: "ZZZ", name: "Example Z", price: 2, change1d: -3.5, yearLow: 1.9, yearHigh: 4,
  fromLow: .05, fromHigh: -.5, dollarVolume: 510_000, nearLow: true,
};
const file: CheapFile = {
  version: 1, session: "2026-12-18", generatedAt: "2026-12-19T00:00:00Z", evaluated: 10,
  rows: [first, { ...first, symbol: "AAA", nearLow: false, fromLow: .2, change1d: null }],
};

describe("Cheap stocks table", () => {
  it("puts the near-low badge next to the ticker and keeps rows in snapshot order", () => {
    const html = renderToStaticMarkup(<CheapStocks file={file}/>);
    expect(html).toMatch(/<b>ZZZ<\/b><\/a><span[^>]*>Near its 1-year low<\/span>/);
    expect(html.indexOf("/stocks/ZZZ")).toBeLessThan(html.indexOf("/stocks/AAA"));
    expect(html.match(/Near its 1-year low/g)).toHaveLength(1);
    expect(html).toContain("−3.5%");
    expect(html).toContain(">—</td>");
  });

  it("keeps below-high as the rightmost metric and leaves the watchlist action available", () => {
    const html = renderToStaticMarkup(<CheapStocks file={file}/>);
    expect(html).toMatch(/Below 1-year high(?:<[^>]+>)*<\/th><\/tr>/);
    expect(html).toMatch(/Add ZZZ to watchlist<\/button><\/td><td[^>]*>−50\.0%<\/td><\/tr>/);
    expect(html).toContain("Close of 18 Dec 2026");
  });
});
it("lists cheap stocks with distance from the low, a near-low note, and no buy language",()=>{
 const html=renderToStaticMarkup(<CheapStocks file={{version:1,session:"2026-12-18",generatedAt:"",evaluated:3000,rows:[{symbol:"LOW",name:"Low Co",price:1.25,change1d:-4.2,yearLow:1.2,yearHigh:5,fromLow:.04,fromHigh:-.75,dollarVolume:2e6,nearLow:true}]}}/>);
 expect(html).toContain("LOW");expect(html).toContain("$1.25");expect(html).toContain("Near its 1-year low");expect(html).toContain("+4.0%");expect(html).toContain("−75.0%");
 expect(html).toContain("not a signal to buy");expect(html.toLowerCase()).not.toContain("buy now");
 expect(renderToStaticMarkup(<CheapStocks file={null}/>)).toContain("being prepared");
});

const orderedRows=Array.from({length:32},(_,i)=>({...first,symbol:"TEST"+String(i+1).padStart(2,"0")}));

it("renders only the first 15 cheap stocks with accessible paging controls",()=>{
 const html=renderToStaticMarkup(<CheapStocks file={{...file,rows:orderedRows}}/>);
 expect(html.match(/scope="row"/g)).toHaveLength(15);
 expect(html).toContain('href="/stocks/TEST01"');
 expect(html).toContain('href="/stocks/TEST15"');
 expect(html).not.toContain('href="/stocks/TEST16"');
 expect(html).toContain('aria-label="Stocks $5 and under pages"');
 expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Previous<\/button>/);
 expect(html).toMatch(/<button(?![^>]*disabled)[^>]*>Next<\/button>/);
 expect(html).toContain("Page 1 of 3");
});

it("scopes the section gap and larger type to the cheap-stocks CSS module",()=>{
 const html=renderToStaticMarkup(<CheapStocks file={file}/>);
 const css=readFileSync(new URL("./cheap-stocks.module.css",import.meta.url),"utf-8");
 expect(html).toMatch(/<section class="d-block [^"]*section[^"]*" aria-label="Stocks \$5 and under">/);
 expect(css).toMatch(/\.section\s*\{[^}]*margin-block-start:/);
 expect(css).toMatch(/\.table\.table\s*\{[^}]*font-size:/);
 expect(css).toMatch(/\.table\.table thead th\s*\{[^}]*font-size:\s*\.875rem/);
 expect(html).toMatch(/role="region" aria-label="Stocks \$5 and under table"/);
});

it("preserves source order across nonoverlapping pages and a short final page",()=>{
 const firstPage=cheapStockPage(orderedRows,0), second=cheapStockPage(orderedRows,1), last=cheapStockPage(orderedRows,2);
 expect([firstPage.rows.length,second.rows.length,last.rows.length]).toEqual([15,15,2]);
 expect(last).toMatchObject({index:2,pageCount:3,start:30,end:32});
 expect([...firstPage.rows,...second.rows,...last.rows]).toEqual(orderedRows);
 expect(cheapStockPage(Array.from({length:200},(_,i)=>i),13)).toMatchObject({index:13,pageCount:14,start:195,end:200,rows:[195,196,197,198,199]});
});

it("clamps an expired page when the refreshed list shrinks, including empty data",()=>{
 expect(cheapStockPage(orderedRows.slice(0,17),8)).toMatchObject({index:1,pageCount:2,rows:orderedRows.slice(15,17)});
 expect(cheapStockPage([],12)).toMatchObject({index:0,pageCount:1,start:0,end:0,rows:[]});
 expect(cheapStockPage(orderedRows,-1).index).toBe(0);
 expect(cheapStockPage(orderedRows,Infinity).index).toBe(0);
 expect(renderToStaticMarkup(<CheapStocks file={{...file,rows:[]}}/>)).not.toContain("Stocks $5 and under pages");
});

it("makes all four numerical headers keyboard-accessible sort buttons",()=>{
 const html=renderToStaticMarkup(<CheapStocks file={file}/>);
 for(const label of ["Last close","Last day","Above 1-year low","Below 1-year high"]){
  expect(html).toMatch(new RegExp('<th[^>]+aria-sort="none"[^>]*><button[^>]*>'+label));
 }
});

it("sorts all 200 rows before slicing pages in either direction, keeping missing data last",()=>{
 const keys=["price","change1d","fromLow","fromHigh"] as const;
 type Key=typeof keys[number];
 const sort=(cheap as unknown as {sortCheapStockRows:(rows:readonly CheapRow[],sort:{key:Key;dir:"asc"|"desc"}|null)=>readonly CheapRow[]}).sortCheapStockRows;
 expect(typeof sort).toBe("function");
 const rows=Array.from({length:200},(_,i)=>({...first,symbol:"T"+i,price:1+i/100,change1d:i===50?null:i-100,fromLow:i/100,fromHigh:-1+i/200}));
 for(const key of keys){
  const desc=sort(rows,{key,dir:"desc"}),asc=sort(rows,{key,dir:"asc"});
  expect(cheapStockPage(desc,0).rows[0].symbol).toBe("T199");
  expect(cheapStockPage(asc,0).rows[0].symbol).toBe("T0");
  expect(cheapStockPage(desc,13).rows).toHaveLength(5);
  expect(new Set(desc.map(r=>r.symbol)).size).toBe(200);
  if(key==="change1d"){expect(desc[199].symbol).toBe("T50");expect(asc[199].symbol).toBe("T50");}
 }
 expect(rows[0].symbol).toBe("T0");
 expect(sort(rows,null)).toEqual(rows);
});

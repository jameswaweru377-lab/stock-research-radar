import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { CheapFile } from "../lib/market/cheap-stocks";
import { CheapStocks } from "./cheap-stocks";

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
    expect(html).toMatch(/Below 1-year high<\/th><\/tr>/);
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

import { describe, expect, it } from "vitest";
import { parseExchangeDirectory } from "./exchange-directory.server";
import { pageMarketListings } from "./listing-browser";

const nasdaqHeader = "Symbol|Security Name|Market Category|Test Issue|Financial Status|Round Lot Size|ETF|NextShares";
const otherHeader = "ACT Symbol|Security Name|Exchange|CQS Symbol|ETF|Round Lot Size|Test Issue|NASDAQ Symbol";
const footer = "File Creation Time: 1204202621:32|||||||";

describe("exchange directory", () => {
  it("keeps listings outside the first page searchable, including ETFs and share classes", () => {
    const stocks = Array.from({ length: 50 }, (_, index) => `AB${index}|Listing ${index}|Q|N|N|100|N|N`);
    const nasdaq = [nasdaqHeader, ...stocks, "TEST|Test listing|Q|Y|N|100|N|N", footer].join("\r\n");
    const other = [otherHeader, "BRK.B|Berkshire Hathaway Class B|N|BRK.B|N|100|N|BRK.B", "SPY|SPDR S&P 500 ETF|P|SPY|Y|100|N|SPY", footer].join("\n");
    const records = parseExchangeDirectory(nasdaq, other);
    expect(pageMarketListings(records, "", 1)).toMatchObject({ total: 52, pages: 2 });
    expect(pageMarketListings(records, "BRK.B", 1).rows).toEqual([{ symbol: "BRK.B", name: "Berkshire Hathaway Class B", exchange: "NYSE" }]);
    expect(pageMarketListings(records, "SPY", 1).total).toBe(1);
    expect(pageMarketListings(records, "TEST", 1).total).toBe(0);
  });

  it("rejects a truncated directory instead of showing partial coverage as complete", () => {
    expect(() => parseExchangeDirectory(nasdaqHeader + "\n" + footer, otherHeader)).toThrow();
  });
});

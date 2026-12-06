import {describe,expect,it,vi} from "vitest";
vi.mock("next/navigation",()=>({useRouter:()=>({push:vi.fn()})}));
import {renderToStaticMarkup} from "react-dom/server";
import {CryptoMarketWorkspace} from "./crypto-market-workspace";
import {cryptoPairs,cryptoChartHref} from "../lib/market/crypto-market";

describe("cryptocurrencies navigation",()=>{
  it("renders a list-only market tab with one dedicated chart link per pair",()=>{
    const html=renderToStaticMarkup(<CryptoMarketWorkspace/>);
    expect(html).toContain("Cryptocurrencies");
    expect(html).toContain('aria-label="Cryptocurrency markets"');
    for(const {symbol} of cryptoPairs) expect(html).toContain('href="'+cryptoChartHref(symbol)+'"');
    expect(html).not.toContain('aria-label="Crypto price chart"');
  });
  it("renders only the chosen pair's chart and a back link, retaining every interval",()=>{
    const html=renderToStaticMarkup(<CryptoMarketWorkspace chartSymbol="ETH/USD"/>);
    expect(html).toContain("ETH/USD Chart");
    expect(html).toContain('href="/crypto-markets"');
    expect(html).toContain('aria-label="Crypto price chart"');
    expect(html).toContain("Crypto one-minute strategy validation");
    expect(html).toContain("Load 1m validation history");
    expect(html).not.toContain('aria-label="Cryptocurrency markets"');
    expect(html).toMatch(/aria-pressed="true"[^>]*>1m<\/button>/);
    for(const label of ["1 tick","1s","5s","15s","1m","5m","15m","1h"]) expect(html).toContain(">"+label+"</button>");
  });
});

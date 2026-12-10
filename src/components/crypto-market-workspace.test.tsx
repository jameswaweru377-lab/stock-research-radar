import {describe,expect,it,vi} from "vitest";
vi.mock("next/navigation",()=>({useRouter:()=>({push:vi.fn()})}));
import {renderToStaticMarkup} from "react-dom/server";
import {CryptoMarketWorkspace} from "./crypto-market-workspace";
import {cryptoPairs,cryptoChartHref,cryptoOverviewHref,cryptoIntervals} from "../lib/market/crypto-market";

describe("cryptocurrencies navigation",()=>{
 it("renders a list-only market tab with one overview link per supported pair",()=>{
  const html=renderToStaticMarkup(<CryptoMarketWorkspace/>);
  expect(html).toContain("Cryptocurrencies");expect(html).toContain('aria-label="Cryptocurrency markets"');
  for(const {symbol} of cryptoPairs)expect(html).toContain('href="'+cryptoOverviewHref(symbol)+'"');
  expect(html).not.toContain('aria-label="Crypto price chart"');
 });
 it("renders the selected pair in the shared full chart workspace with the interval menu",()=>{
  const html=renderToStaticMarkup(<CryptoMarketWorkspace chartSymbol="ETH/USD"/>);
  expect(html).toContain("ETHUSD · 1 · Crypto");
  expect(html).toContain('aria-label="Chart toolbar"');expect(html).toContain('data-full-workspace="true"');
  for(const label of ["Watchlist","Details","Before you buy","Stock Copilot","Performance"]) expect(html).toContain('aria-label="'+label+'" aria-expanded="false"');
  expect(html).not.toContain('id="chart-side-panel"');
  expect(html).toContain('aria-label="Chart interval: 1 minute"');expect(html).not.toContain('aria-label="Cryptocurrency markets"');
  expect(cryptoIntervals).toEqual(["1T","1s","2s","5s","10s","15s","1m","5m","15m","1h","4h","1d","1w","1mo"]);
 });
 it("renders a crypto overview with a dedicated chart and stock-only risk disclosure",()=>{
  const html=renderToStaticMarkup(<CryptoMarketWorkspace overviewSymbol="ETH/USD"/>);
  expect(html).toContain('href="'+cryptoChartHref("ETH/USD")+'"');
  expect(html).toContain("Risk observations are validated for US stocks only; not shown for crypto.");
  expect(html).not.toContain("Before you buy");
 });
});

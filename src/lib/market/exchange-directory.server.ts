import { unstable_cache } from "next/cache";
import { fetchWithoutRedirect } from "../fetch-without-redirect";
import type { MarketListing } from "./listing-browser";

const directory = "https://www.nasdaqtrader.com/dynamic/SymDir/";
const maxBytes = 2_000_000;
const exchanges: Record<string, string> = {
  A: "NYSE American", F: "Texas Stock Exchange", M: "NYSE Texas", N: "NYSE",
  P: "NYSE Arca", V: "IEX", Z: "Cboe BZX",
};

function readListings(text: string, nasdaq: boolean): MarketListing[] {
  const lines = text.trimEnd().split(/\r?\n/);
  const header = lines.shift()?.split("|");
  const footer = lines.pop();
  const symbol = header?.indexOf(nasdaq ? "Symbol" : "ACT Symbol") ?? -1;
  const name = header?.indexOf("Security Name") ?? -1;
  const test = header?.indexOf("Test Issue") ?? -1;
  const etf = header?.indexOf("ETF") ?? -1;
  const venue = header?.indexOf("Exchange") ?? -1;
  if (symbol < 0 || name < 0 || test < 0 || (!nasdaq && venue < 0) ||
      !/^File Creation Time:\s*\d{10}:\d{2}\|+$/.test(footer ?? "") || lines.length > 25_000) {
    throw new Error("Invalid Nasdaq Trader directory.");
  }

  const listings: MarketListing[] = [];
  for (const line of lines) {
    const cells = line.split("|");
    const ticker = cells[symbol]?.trim();
    const label = cells[name]?.trim();
    const exchange = nasdaq ? "Nasdaq" : exchanges[cells[venue]] ?? (cells[venue] ? "Exchange " + cells[venue] : null);
    if (cells[test] !== "N" || !ticker || !/^[A-Z0-9][A-Z0-9./$^+!-]{0,19}$/.test(ticker) ||
        !label || label.length > 255 || !exchange) continue;
    listings.push({ symbol: ticker, name: label, exchange, ...(cells[etf] === "Y" ? {etf:true} : {}) });
  }
  if (!listings.length) throw new Error("Nasdaq Trader returned an empty directory.");
  return listings;
}

export function parseExchangeDirectory(nasdaq: string, other: string): MarketListing[] {
  const listings = new Map<string, MarketListing>();
  for (const row of [...readListings(nasdaq, true), ...readListings(other, false)]) {
    if (!listings.has(row.symbol)) listings.set(row.symbol, row);
  }
  return [...listings.values()].sort((a, b) => a.symbol.localeCompare(b.symbol, "en-US"));
}

async function fetchDirectoryFile(file: string) {
  const res = await fetchWithoutRedirect(directory + file, { cache: "no-store", signal: AbortSignal.timeout(6_000) });
  if (!res.ok || !res.body) {
    await res.body?.cancel();
    throw new Error("Nasdaq Trader listing file unavailable.");
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) return text + decoder.decode();
      bytes += chunk.value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        throw new Error("Nasdaq Trader listing file exceeded its size limit.");
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
  } finally { reader.releaseLock(); }
}

export const getExchangeDirectory = unstable_cache(async () => {
  const [nasdaq, other] = await Promise.all([fetchDirectoryFile("nasdaqlisted.txt"), fetchDirectoryFile("otherlisted.txt")]);
  return parseExchangeDirectory(nasdaq, other);
}, ["nasdaq-trader-exchange-directory-v2"], { revalidate: 21_600 });

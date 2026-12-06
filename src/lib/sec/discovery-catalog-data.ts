export const SEC_DISCOVERY_URL = "https://www.sec.gov/files/company_tickers_exchange.json";
export const SEC_DISCOVERY_SOURCE = "SEC EDGAR ticker and exchange associations";
export const DISCOVERY_LIMIT = 30;
const MAX_SOURCE_ROWS = 30_000;
const SYMBOL = /^[A-Z][A-Z0-9.-]{0,9}$/;
const exchanges = new Map([
  ["NASDAQ", "Nasdaq"], ["NYSE", "NYSE"], ["NYSE AMERICAN", "NYSE American"], ["NYSE MKT", "NYSE MKT"],
  ["AMEX", "AMEX"], ["NYSE ARCA", "NYSE Arca"], ["CBOE", "Cboe"], ["CBOE BZX", "Cboe BZX"], ["CBOE EDGX", "Cboe EDGX"],
]);
export type SecListingAssociation = { symbol: string; name: string; exchange: string; cik: string };
export type SecCatalogCoverage = {
  sourceRows: number; eligibleCount: number; uniqueIssuers: number; ambiguousTickers: number; malformedRows: number;
};
export type SecCatalog = {
  source: typeof SEC_DISCOVERY_SOURCE; sourceUrl: typeof SEC_DISCOVERY_URL; retrievedAt: string;
  records: SecListingAssociation[]; coverage: SecCatalogCoverage;
};
export type SecCatalogResult = { status: "ok"; catalog: SecCatalog } | { status: "unavailable"; reason: string };
export type DiscoveryResponse =
  | { status: "ok"; source: string; sourceUrl: string; retrievedAt: string; coverage: SecCatalogCoverage; query: string; matches: number; results: (SecListingAssociation & { curated: boolean })[] }
  | { status: "unavailable" | "error"; reason: string };

function ticker(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toUpperCase();
  return SYMBOL.test(normalized) ? normalized : null;
}
export function parseDiscoverySymbol(value: unknown): string | null {
  return ticker(value);
}
function cikValue(value: unknown): string | null {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > 9_999_999_999) return null;
  return String(value).padStart(10, "0");
}
function identityName(value: unknown): string | null {
  if (typeof value !== "string" || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value) || value.length > 300) return null;
  const normalized = value.trim().replace(/\s+/g, " ");
  return normalized.length > 0 && normalized.length <= 240 ? normalized : null;
}

/** Enforce named SEC fields, preserve distinct known share-class associations, and
 * exclude conflicts across the entire source, including OTC/non-exchange records.
 * A unique CIK identifies a filer, not a verified security type.
 */
export function normalizeSecCatalog(payload: unknown, retrievedAt: string): SecCatalog {
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || !Number.isFinite(Date.parse(retrievedAt))) throw Error("Invalid SEC discovery catalog.");
  const { fields, data } = payload as { fields?: unknown; data?: unknown };
  const required = ["cik", "name", "ticker", "exchange"];
  if (!Array.isArray(fields) || fields.length !== 4 || !required.every(field => fields.includes(field)) ||
      !Array.isArray(data) || !data.length || data.length > MAX_SOURCE_ROWS) throw Error("Invalid or oversized SEC discovery catalog.");
  const [cikIndex, nameIndex, tickerIndex, exchangeIndex] = required.map(field => fields.indexOf(field));
  type SourceRecord = { symbol: string; cik: string; name: string; exchange: string | null };
  const associations = new Map<string, SourceRecord>();
  const ambiguous = new Set<string>();
  const malformedTickers = new Set<string>();
  const issuerNames = new Map<string, Set<string>>();
  let malformedRows = 0;
  for (const row of data) {
    if (!Array.isArray(row)) { malformedRows++; continue; }
    const symbol = ticker(row[tickerIndex]);
    const cik = cikValue(row[cikIndex]);
    const name = identityName(row[nameIndex]);
    const rawExchange = row[exchangeIndex];
    const exchange = typeof rawExchange === "string" ? rawExchange.trim().toUpperCase() : null;
    if (row.length !== 4 || !symbol || !cik || !name || (rawExchange !== null && (!exchange || exchange.length > 40 || /[\u0000-\u001F]/.test(exchange)))) {
      if (symbol) malformedTickers.add(symbol);
      malformedRows++;
      continue;
    }
    const nameKey = name.toLocaleUpperCase("en-US");
    const names = issuerNames.get(cik) ?? new Set<string>();
    names.add(nameKey);
    issuerNames.set(cik, names);
    const previous = associations.get(symbol);
    if (previous) {
      if (previous.cik !== cik || previous.exchange !== exchange || previous.name.toLocaleUpperCase("en-US") !== nameKey) ambiguous.add(symbol);
    } else associations.set(symbol, { symbol, cik, name, exchange });
  }
  const records: SecListingAssociation[] = [];
  for (const row of associations.values()) {
    if (malformedTickers.has(row.symbol) || (issuerNames.get(row.cik)?.size ?? 0) > 1) ambiguous.add(row.symbol);
    if (ambiguous.has(row.symbol) || !row.exchange) continue;
    const exchange = exchanges.get(row.exchange);
    if (exchange) records.push({ ...row, exchange });
  }
  records.sort((a, b) => a.symbol.localeCompare(b.symbol, "en-US"));
  if (!records.length) throw Error("SEC discovery catalog contained no eligible associations.");
  return {
    source: SEC_DISCOVERY_SOURCE, sourceUrl: SEC_DISCOVERY_URL, retrievedAt, records,
    coverage: {
      sourceRows: data.length, eligibleCount: records.length, uniqueIssuers: new Set(records.map(row => row.cik)).size,
      ambiguousTickers: ambiguous.size, malformedRows,
    },
  };
}

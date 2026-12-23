import type { ScreenerTrendReturns } from "./market-table-metrics";
import type { MarketDiscoveryRow } from "./market-discovery";
import type { IssuerScreenRecord } from "./market-wide-research";
import type { ScreenFundamentals } from "../market/sec-fundamentals";

/** `fundamentals` holds SEC annual facts joined by ticker (see sec-fundamentals.ts). */
export type ScreenRow = MarketDiscoveryRow & { financial?: IssuerScreenRecord; fundamentals?: ScreenFundamentals; trendReturns?: ScreenerTrendReturns };
type Metric = (row: ScreenRow) => number | null | undefined;
type Format = "money" | "compact-money" | "number" | "percent" | "multiple" | "phase";
type Column = { label: string; format: Format; read: Metric };
const missing = () => null;

export const columns = {
  price: { label: "Close", format: "money", read: row => row.latestClose },
  change: { label: "Change", format: "percent", read: row => row.returnPercent },
  volume: { label: "Volume", format: "number", read: row => row.metrics?.volume },
  dollars: { label: "Est. traded value", format: "compact-money", read: row => row.metrics?.estimatedDollarVolume },
  relvol: { label: "Relative volume", format: "multiple", read: row => row.metrics?.relativeVolume },
  week: { label: "1 week", format: "percent", read: row => row.metrics?.weekReturn },
  month: { label: "1 month", format: "percent", read: row => row.metrics?.monthReturn },
  fiveDay: { label: "5 days", format: "percent", read: row => row.trendReturns?.fiveDay },
  fortnight: { label: "2 weeks", format: "percent", read: row => row.trendReturns?.fortnight },
  halfYear: { label: "6 months", format: "percent", read: row => row.trendReturns?.halfYear },
  yearReturn: { label: "1 year", format: "percent", read: row => row.trendReturns?.yearReturn },
  twoYear: { label: "2 years", format: "percent", read: row => row.trendReturns?.twoYear },
  spy: { label: "vs. SPY (pp)", format: "number", read: row => row.relativePercentPoints },
  rsi: { label: "RSI (14)", format: "number", read: row => row.metrics?.rsi },
  atr: { label: "ATR (14) / close", format: "percent", read: row => row.metrics?.atrPercent },
  high: { label: "20-session high", format: "money", read: row => row.metrics?.high20 },
  low: { label: "20-session low", format: "money", read: row => row.metrics?.low20 },
  beta: { label: "Beta vs. S&P 500 (1 year)", format: "number", read: row => row.metrics?.beta1y },
  revenue: { label: "Annual revenue growth", format: "percent", read: row => row.financial?.revenueGrowth },
  earnings: { label: "Annual earnings growth", format: "percent", read: row => row.financial?.profitGrowth },
  fcf: { label: "Free cash flow", format: "compact-money", read: row => row.financial?.freeCashFlow },
  debt: { label: "Debt / assets", format: "percent", read: row => row.financial?.debtToAssets },
  cap: { label: "Market cap (est.)", format: "compact-money", read: row => row.fundamentals?.marketCap },
  pe: { label: "P/E", format: "multiple", read: row => row.fundamentals?.pe },
  ps: { label: "P/S", format: "multiple", read: row => row.fundamentals?.ps },
  pfcf: { label: "P/FCF", format: "multiple", read: row => row.fundamentals?.pfcf },
  sales: { label: "Annual revenue", format: "compact-money", read: row => row.fundamentals?.revenue },
  salesGrowth: { label: "Revenue growth", format: "percent", read: row => row.fundamentals?.revenueGrowth },
  profit: { label: "Net income", format: "compact-money", read: row => row.fundamentals?.netIncome },
  netMargin: { label: "Net margin", format: "percent", read: row => row.fundamentals?.netMargin },
  secFcf: { label: "Free cash flow", format: "compact-money", read: row => row.fundamentals?.freeCashFlow },
  fcfMargin: { label: "FCF margin", format: "percent", read: row => row.fundamentals?.fcfMargin },
  roe: { label: "Return on equity", format: "percent", read: row => row.fundamentals?.roe },
  leverage: { label: "Liabilities / equity", format: "multiple", read: row => row.fundamentals?.liabilitiesToEquity },
  current: { label: "Current ratio", format: "multiple", read: row => row.fundamentals?.currentRatio },
  yield: { label: "Dividend yield", format: "percent", read: row => row.fundamentals?.dividendYield },
  payout: { label: "Payout ratio", format: "percent", read: row => row.fundamentals?.payoutRatio },
  qRevenue: { label: "Quarter revenue", format: "compact-money", read: row => row.fundamentals?.quarterRevenue },
  qRevenueGrowth: { label: "Quarter revenue growth (YoY)", format: "percent", read: row => row.fundamentals?.quarterRevenueGrowth },
  qProfit: { label: "Quarter net income", format: "compact-money", read: row => row.fundamentals?.quarterNetIncome },
  qEarningsGrowth: { label: "Quarter earnings growth (YoY)", format: "percent", read: row => row.fundamentals?.quarterEarningsGrowth },
  // Lifecycle phase (lifecycle-v1): sorts startup → decline; Unclear and Not labelled have no rank and sort last.
  phase: { label: "Lifecycle phase", format: "phase", read: row => row.fundamentals?.lifecycle?.rank },
  growth3y: { label: "Revenue growth a year (3 yr)", format: "percent", read: row => row.fundamentals?.lifecycle?.growth },
  opMargin: { label: "Operating margin (3-yr median)", format: "percent", read: row => row.fundamentals?.lifecycle?.margin },
  marginTrend: { label: "Margin trend (pp)", format: "number", read: row => row.fundamentals?.lifecycle?.marginTrend },
  cashReturn: { label: "Cash returned / operating cash flow", format: "percent", read: row => row.fundamentals?.lifecycle?.cashReturn },
  extended: { label: "Extended price", format: "money", read: missing },
  extendedChange: { label: "Extended change", format: "percent", read: missing },
  extendedVolume: { label: "Extended volume", format: "number", read: missing },
} satisfies Record<string, Column>;

export type ColumnKey = keyof typeof columns;
type View = { label: string; columns: readonly ColumnKey[]; note?: string; financial?: boolean; sec?: boolean; quarter?: boolean };
export const views = {
  overview: { label: "Overview", columns: ["price", "change", "volume", "relvol", "dollars", "spy"] },
  performance: { label: "Performance", columns: ["price", "change", "week", "month", "spy"] },
  technicals: { label: "Technicals", columns: ["price", "rsi", "atr", "high", "low", "beta"] },
  fundamentals: { label: "Fundamentals", columns: ["price", "sales", "salesGrowth", "netMargin", "fcfMargin", "roe"], sec: true },
  valuation: { label: "Valuation", columns: ["price", "cap", "pe", "ps", "pfcf"], sec: true, note: "Multiples use the last completed close and the company's latest full-year SEC filing. Market cap is an estimate from diluted weighted-average shares. A loss or negative cash flow leaves the multiple blank, a P/E under 1 is left blank as a likely data slip, and preferred shares, notes and second share classes show no multiples." },
  health: { label: "Balance sheet", columns: ["price", "leverage", "current", "secFcf", "profit"], sec: true },
  quarterly: { label: "Latest quarter", columns: ["price", "qRevenue", "qRevenueGrowth", "qProfit", "qEarningsGrowth"], sec: true, quarter: true,
    note: "Each company's latest calendar quarter from its 10-Q, compared with the same quarter a year earlier. Earnings growth is blank when the year-earlier quarter was a loss." },
  dividends: { label: "Dividends", columns: ["price", "yield", "payout", "profit"], sec: true,
    note: "Dividend yield is the latest full year's dividends per share from SEC filings divided by the last completed close. Payout ratio is cash dividends paid divided by net income, blank on a loss. A stock split after the filing can distort the yield, and yields above 40% are left blank as likely special payouts or data slips. Preferred shares, notes and second share classes show no yield, because the filing's dividends are for the common shares." },
  lifecycle: { label: "Lifecycle", columns: ["phase", "growth3y", "opMargin", "marginTrend", "cashReturn"], sec: true,
    note: "Lifecycle phase from four calendar years of SEC annual figures: revenue growth, operating margin trend and how much operating cash flow went to dividends and buybacks. Unclear means no rule fits; banks, insurers, REITs and funds are not labelled. Research only, not advice." },
  profitability: { label: "Profitability", columns: ["revenue", "earnings", "fcf", "debt"], financial: true },
  statements: { label: "Financial statements", columns: ["revenue", "earnings", "debt", "fcf"], financial: true },
  hours: { label: "Extended hours", columns: ["price", "extended", "extendedChange", "extendedVolume"], note: "Pre-market and after-hours prices and volume are unavailable from this completed daily feed." },
} satisfies Record<string, View>;

type Preset = { label: string; preferred?: keyof typeof views; metric?: ColumnKey; asc?: boolean; include?: (row: ScreenRow) => boolean; unavailable?: string };
export const presets = {
  all: { label: "All stocks" },
  gainers: { label: "Top gainers", metric: "change", include: row => (row.returnPercent ?? 0) > 0 },
  losers: { label: "Biggest losers", metric: "change", asc: true, include: row => (row.returnPercent ?? 0) < 0 },
  active: { label: "Most active", metric: "volume" },
  unusual: { label: "Unusual volume", metric: "relvol", include: row => (row.metrics?.relativeVolume ?? 0) >= 2 },
  volatile: { label: "Most volatile", preferred: "technicals", metric: "atr" },
  beta: { label: "High beta", preferred: "technicals", metric: "beta", include: row => (row.metrics?.beta1y ?? 0) > 1 },
  overbought: { label: "Overbought", preferred: "technicals", metric: "rsi", include: row => (row.metrics?.rsi ?? 0) >= 70 },
  oversold: { label: "Oversold", preferred: "technicals", metric: "rsi", asc: true, include: row => (row.metrics?.rsi ?? 100) <= 30 },
  "profitable-growth": { label: "Profitable growth", preferred: "fundamentals", metric: "salesGrowth",
    include: row => (row.fundamentals?.revenueGrowth ?? 0) >= 15 && (row.fundamentals?.netMargin ?? 0) > 0 && (row.fundamentals?.freeCashFlow ?? 0) > 0 },
  value: { label: "Low P/E", preferred: "valuation", metric: "pe", asc: true,
    include: row => (row.fundamentals?.pe ?? 0) > 0 && (row.fundamentals?.pe ?? 0) <= 15 && (row.fundamentals?.marketCap ?? 0) >= 300e6 },
  "cash-machines": { label: "High free-cash-flow margin", preferred: "fundamentals", metric: "fcfMargin",
    include: row => (row.fundamentals?.fcfMargin ?? 0) >= 20 && (row.fundamentals?.revenue ?? 0) >= 100e6 },
  quality: { label: "High return on equity", preferred: "fundamentals", metric: "roe",
    include: row => (row.fundamentals?.roe ?? 0) >= 20 && (row.fundamentals?.liabilitiesToEquity ?? Infinity) <= 2 },
  "low-debt": { label: "Strong balance sheet", preferred: "health", metric: "current",
    include: row => (row.fundamentals?.currentRatio ?? 0) >= 2 && (row.fundamentals?.liabilitiesToEquity ?? Infinity) <= 0.5 },
  "large-cap": { label: "Largest companies", preferred: "valuation", metric: "cap" },
  dividend: { label: "Dividend payers", preferred: "dividends", metric: "yield",
    include: row => (row.fundamentals?.dividendYield ?? 0) >= 2 && (row.fundamentals?.payoutRatio ?? 0) > 0 && (row.fundamentals?.payoutRatio ?? Infinity) <= 80 },
  "quarter-growth": { label: "Growing this quarter", preferred: "quarterly", metric: "qRevenueGrowth",
    include: row => (row.fundamentals?.quarterRevenueGrowth ?? 0) >= 15 && (row.fundamentals?.quarterEarningsGrowth ?? 0) > 0 },
  "phase-startup": { label: "Phase: startup", preferred: "lifecycle", metric: "phase", include: row => row.fundamentals?.lifecycle?.phase === "startup" },
  "phase-hyper": { label: "Phase: hyper growth", preferred: "lifecycle", metric: "growth3y", include: row => row.fundamentals?.lifecycle?.phase === "hyper-growth" },
  "phase-leverage": { label: "Phase: operating leverage", preferred: "lifecycle", metric: "marginTrend", include: row => row.fundamentals?.lifecycle?.phase === "operating-leverage" },
  "phase-return": { label: "Phase: capital return", preferred: "lifecycle", metric: "cashReturn", include: row => row.fundamentals?.lifecycle?.phase === "capital-return" },
  "phase-decline": { label: "Phase: decline", preferred: "lifecycle", metric: "growth3y", asc: true, include: row => row.fundamentals?.lifecycle?.phase === "decline" },
  penny: { label: "Under $5", metric: "price", asc: true, include: row => row.latestClose !== null && row.latestClose < 5 },
  "pre-gainers": { label: "Pre-market gainers", preferred: "hours", unavailable: "Verified pre-market rankings are unavailable." },
  "pre-losers": { label: "Pre-market losers", preferred: "hours", unavailable: "Verified pre-market rankings are unavailable." },
  "pre-active": { label: "Pre-market most active", preferred: "hours", unavailable: "Verified pre-market volume is unavailable." },
  "pre-gap": { label: "Pre-market gaps", preferred: "hours", unavailable: "Verified pre-market gaps are unavailable." },
  "after-gainers": { label: "After-hours gainers", preferred: "hours", unavailable: "Verified after-hours rankings are unavailable." },
  "after-losers": { label: "After-hours losers", preferred: "hours", unavailable: "Verified after-hours rankings are unavailable." },
  "after-active": { label: "After-hours most active", preferred: "hours", unavailable: "Verified after-hours volume is unavailable." },
  "52-high": { label: "52-week highs", preferred: "technicals", unavailable: "The daily scan does not carry a full year of market-wide history." },
  "52-low": { label: "52-week lows", preferred: "technicals", unavailable: "The daily scan does not carry a full year of market-wide history." },
  "all-high": { label: "All-time highs", preferred: "technicals", unavailable: "Verified all-time history is unavailable across the catalog." },
  "all-low": { label: "All-time lows", preferred: "technicals", unavailable: "Verified all-time history is unavailable across the catalog." },
  otc: { label: "Pink Sheet / OTC", unavailable: "OTC listings and prices require a separate authorized feed." },
} satisfies Record<string, Preset>;

export const getPreset = (key: keyof typeof presets): Preset => presets[key];
export const getView = (key: keyof typeof views): View => views[key];
const member = <T extends object>(options: T, key: string | undefined): key is Extract<keyof T, string> => !!key && Object.hasOwn(options, key);
const field = (raw: Record<string, string | string[] | undefined>, key: string) => typeof raw[key] === "string" ? raw[key] : undefined;

/** Your own filters: a lower or upper limit on any column that has data. Limits use the units
 * the table shows (percent columns in percentage points, compact money in millions of USD). */
export type FilterOp = "min" | "max";
export type ScreenFilter = { key: ColumnKey; op: FilterOp; value: number };
export const MAX_FILTERS = 6;
export const filterableColumns = (Object.keys(columns) as ColumnKey[]).filter(key => (columns[key] as Column).read !== missing && columns[key].format !== "phase");
export const filterScale = (key: ColumnKey) => columns[key].format === "compact-money" ? 1e6 : 1;
export const filterUnit = (key: ColumnKey) => ({ money: "USD", "compact-money": "USD millions", number: "", percent: "%", multiple: "×", phase: "" } as const)[columns[key].format];
const filterPattern = /^([A-Za-z]{1,20}):(min|max):(-?\d{1,12}(?:\.\d{1,6})?)$/;
const filterable = new Set<string>(filterableColumns);
function oneFilter(key: string | undefined, op: string | undefined, value: string | undefined): ScreenFilter | null {
  const trimmed = (value ?? "").trim();
  if (!key || !filterable.has(key) || (op !== "min" && op !== "max") || !/^-?\d{1,12}(?:\.\d{1,6})?$/.test(trimmed)) return null;
  const number = Number(trimmed);
  return Number.isFinite(number) ? { key: key as ColumnKey, op, value: number } : null;
}
/** Reads `f=roe:min:20,pe:max:15` (links) and the form rows `fk1`/`fo1`/`fv1` … `fk6`. */
export function parseFilters(raw: Record<string, string | string[] | undefined>): ScreenFilter[] {
  const out: ScreenFilter[] = [];
  const add = (filter: ScreenFilter | null) => {
    if (!filter || out.length >= MAX_FILTERS) return;
    const same = out.findIndex(f => f.key === filter.key && f.op === filter.op);
    if (same >= 0) out[same] = filter; else out.push(filter);
  };
  for (const part of (field(raw, "f") ?? "").slice(0, 400).split(",")) {
    const match = filterPattern.exec(part.trim());
    if (match) add(oneFilter(match[1], match[2], match[3]));
  }
  for (let i = 1; i <= MAX_FILTERS; i++) add(oneFilter(field(raw, "fk" + i), field(raw, "fo" + i), field(raw, "fv" + i)));
  return out;
}
export const encodeFilters = (filters: readonly ScreenFilter[]) => filters.map(f => f.key + ":" + f.op + ":" + f.value).join(",");
export const describeFilter = (f: ScreenFilter) => columns[f.key].label + (f.op === "min" ? " ≥ " : " ≤ ") + f.value + (filterUnit(f.key) === "%" ? "%" : filterUnit(f.key) === "×" ? "×" : filterUnit(f.key) ? " " + filterUnit(f.key) : "");

export function parseMarketQuery(raw: Record<string, string | string[] | undefined>) {
  const p = field(raw, "list"), s = field(raw, "sort");
  const v = field(raw, "view") ?? (field(raw, "fromList") === p ? field(raw, "fromView") : undefined);
  const preset = member(presets, p) ? p : "all";
  const view = member(views, v) ? v : getPreset(preset).preferred ?? "overview";
  const sort: ColumnKey | "symbol" | undefined = s === "symbol" ? s : member(columns, s) && getView(view).columns.includes(s) ? s : undefined;
  const direction = field(raw, "dir") === "asc" ? "asc" : "desc";
  const pageRaw = field(raw, "page");
  return { preset, view, sort, direction, q: (field(raw, "q") ?? "").trim().slice(0, 80),
    exchange: (field(raw, "exchange") ?? "").slice(0, 60), page: pageRaw && /^\d{1,6}$/.test(pageRaw) ? Math.max(1, Number(pageRaw)) : 1,
    filters: parseFilters(raw) };
}

export type MarketQuery = ReturnType<typeof parseMarketQuery>;
export const PAGE_SIZE = 50;

function value(row: ScreenRow, key: ColumnKey) {
  const result = (columns[key] as Column).read(row);
  return typeof result === "number" && Number.isFinite(result) ? result : null;
}
/** A row with no figure for a filtered column is left out: missing evidence never passes a limit. */
function passes(row: ScreenRow, filters: readonly ScreenFilter[]) {
  return filters.every(f => {
    const v = value(row, f.key);
    if (v === null) return false;
    const limit = f.value * filterScale(f.key);
    return f.op === "min" ? v >= limit : v <= limit;
  });
}

export function screenMarket(rows: ScreenRow[], query: MarketQuery) {
  const preset = getPreset(query.preset);
  const term = query.q.toLowerCase();
  const visible = preset.unavailable ? [] : rows.filter(row =>
    (!query.exchange || row.exchange === query.exchange) &&
    (!term || row.symbol.toLowerCase().includes(term) || row.name.toLowerCase().includes(term)) &&
    (!preset.include || preset.include(row)) && (!preset.metric || value(row, preset.metric) !== null) &&
    passes(row, query.filters ?? []));
  const sort: ColumnKey | "symbol" = query.sort ?? preset.metric ?? "symbol";
  const asc = query.sort ? query.direction === "asc" : preset.asc ?? sort === "symbol";
  const compareIdentity = (a: ScreenRow, b: ScreenRow) => a.symbol.localeCompare(b.symbol) || a.exchange.localeCompare(b.exchange) || a.cik.localeCompare(b.cik);
  visible.sort((a, b) => {
    if (sort === "symbol") return compareIdentity(a, b) * (asc ? 1 : -1);
    const x = value(a, sort), y = value(b, sort);
    if (x === null || y === null) return x === y ? compareIdentity(a, b) : x === null ? 1 : -1;
    return (asc ? x - y : y - x) || compareIdentity(a, b);
  });
  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const page = Math.min(query.page, pages);
  return { rows: visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), total: visible.length, page, pages, sort, asc };
}

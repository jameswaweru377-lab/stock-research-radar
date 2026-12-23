import {readAccountDays, type AccountDay} from "@radar/holdings-account";
import type {DisplayQuote} from "@radar/market/display-quote";
import type {PortfolioCompletedChange} from "@radar/portfolio-delayed";
import {decodePortfolioMarks} from "@radar/portfolio-row-quotes";
import {strongLiveCurrent, type StrongLiveReading} from "@radar/market/strong-live-moves";
import {marketSessionOpen, marketSessionState} from "@radar/studio/market-session";
import {isMultipliedFund} from "@radar/market/multiplied-fund";
import {likelyDataError, ordinaryMover} from "@radar/market/mover-data-check";
import type {Bar} from "./chart";
import type {HoldingPrices} from "./portfolio";
import type {Price} from "./price";
import {fetchText, SignedOut, type Session} from "./session";

const site = "https://stock-research-radar.jameswaweru377.workers.dev";
export class ApiError extends Error {constructor(readonly status: number, message: string) {super(message); this.name = "ApiError";}}
export type Watchlist = {accountId: string; symbols: string[]; volatileSymbols: string[]};
export type WatchlistChange = {action: "watchlist-add" | "watchlist-remove"; symbol: string} | {action: "watchlist-set-category"; symbol: string; category: "normal" | "volatile"};
export type Company = {name: string; sector: string | null};
export type Quotes = {live: Record<string, unknown>; completed: Record<string, DisplayQuote>; companies: Record<string, Company>};
export type Headline = {id: string; headline: string; publishedAt: string; source: string; url: string | null};
export type AppStock = {
  symbol: string; name: string; sector: string | null; marketCap: number | null; marketCapAsOf: string | null; session: string | null;
  quality: {asof: string; score: number | null; stocks: number; pe: number | null; revenueGrowth: number | null} | null;
};

/** A stock from a ready-made list, with the price and move the list was ordered by. */
export type Listed = {symbol: string; name: string; sector: string | null; price: Price};
export type Strong = {up: Listed[]; down: Listed[]};
export type Movers = {gainers: Listed[]; losers: Listed[]};
export type Ranked = Listed & {sixMonths: number | null};
export type Rate = {kesPerUsd: number; updatedAt: string; source: string; stale: boolean};
export type Found = {symbol: string; name: string};

type Fields = Record<string, unknown>;
const fields = (value: unknown): Fields | null => value && typeof value === "object" && !Array.isArray(value) ? value as Fields : null;
const text = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const textOrNull = (value: unknown) => text(value) ? value : null;
const number = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const numberOrNull = (value: unknown) => number(value) ? value : null;
const texts = (value: unknown): value is string[] => Array.isArray(value) && value.every(text);
const malformed = () => new ApiError(502, "Radar sent an unexpected reply. Try again.");

function readWatchlist(value: unknown): Watchlist {
  const data = fields(value);
  if (!data || !text(data.accountId) || !texts(data.symbols) || !texts(data.volatileSymbols)) throw malformed();
  return {accountId: data.accountId, symbols: data.symbols, volatileSymbols: data.volatileSymbols};
}
function readCompleted(value: unknown): DisplayQuote | null {
  const q = fields(value);
  if (!q || !text(q.symbol) || !number(q.price) || q.price <= 0 || !text(q.date) || q.source !== "Completed SIP session") return null;
  return {symbol: q.symbol, price: q.price, change: numberOrNull(q.change), changePercent: numberOrNull(q.changePercent), date: q.date, volume: numberOrNull(q.volume) ?? 0, source: q.source};
}
const date = (value: unknown): value is string => text(value) && /^\d{4}-\d{2}-\d{2}$/.test(value);
const moment = (value: unknown): value is string => text(value) && Number.isFinite(Date.parse(value));
/** A row of a ready-made list. Its price is a completed session's close, or a trade when asOf is given. */
function readListed(value: unknown, change: string, when: {closeDate: string} | {asOf: string}): Listed | null {
  const row = fields(value);
  if (!row || !text(row.symbol) || !text(row.name)) return null;
  const price = number(row.price) && row.price > 0 ? row.price : null;
  return {symbol: row.symbol, name: row.name, sector: textOrNull(row.sector), price: {price, changePercent: price === null ? null : numberOrNull(row[change]), asOf: null, closeDate: null, current: "asOf" in when, ...when}};
}
const list = (value: unknown): unknown[] => {if (!Array.isArray(value)) throw malformed(); return value;};
const readCompanies = (value: unknown) => Object.fromEntries(Object.entries(fields(value) ?? {}).flatMap(([symbol, item]) => {
  const company = fields(item);
  return text(company?.name) ? [[symbol, {name: company.name, sector: textOrNull(company.sector)}]] : [];
}));
const present = <V,>(value: V | null): value is V => value !== null;
const groups = (symbols: string[]) => Array.from({length: Math.ceil(symbols.length / 30)}, (_, i) => symbols.slice(i * 30, i * 30 + 30).join(","));

export function createApi(session: Pick<Session, "accessToken">, fetcher: typeof fetch) {
  async function request(path: string, body?: object): Promise<unknown> {
    const send = (token: string) => fetchText(fetcher, site + path, {
      method: body ? "POST" : "GET", headers: {Authorization: "Bearer " + token, ...(body ? {"Content-Type": "application/json"} : {})}, ...(body ? {body: JSON.stringify(body)} : {}),
    });
    let token = await session.accessToken(), reply = await send(token);
    if (reply.status === 401) {
      token = await session.accessToken(token);
      reply = await send(token);
      if (reply.status === 401) throw new SignedOut();
    }
    let data: unknown = null;
    try {data = JSON.parse(reply.body);} catch {}
    if (!reply.ok) {
      const said = fields(data);
      throw new ApiError(reply.status, textOrNull(said?.error) ?? textOrNull(said?.reason) ?? "Radar is unavailable right now. Try again.");
    }
    return data;
  }
  /** The price routes take at most 30 stocks. One failed group must not hide the others. */
  async function grouped(path: string, symbols: string[]) {
    const results = await Promise.allSettled(groups(symbols).map(list => request(path + "?symbols=" + list)));
    const signedOut = results.find(result => result.status === "rejected" && result.reason instanceof SignedOut);
    if (signedOut) throw new SignedOut();
    return results;
  }
  async function companies(symbols: string[]): Promise<Record<string, Company>> {
    const found: Record<string, Company> = {};
    if (symbols.length) for (const result of await grouped("/api/market/display-quotes", symbols)) if (result.status === "fulfilled") Object.assign(found, readCompanies(fields(result.value)?.companies));
    return found;
  }
  return {
    companies,
    /** The newest day saved to the account from the website, or null when nothing is saved. */
    async holdings(): Promise<AccountDay | null> {
      const data = fields(await request("/api/account/holdings?view=latest"));
      try {return readAccountDays(data?.days).at(-1) ?? null;} catch {throw malformed();}
    },
    async holdingPrices(symbols: string[]): Promise<HoldingPrices> {
      if (!symbols.length) return {marks: {}, at: Date.now()};
      const data = fields(await request("/api/market/portfolio-delayed", {symbols})), marks = decodePortfolioMarks(data?.marks, symbols.join(",")), done = fields(data?.completed);
      if (data?.status !== "ok" || !marks) throw malformed();
      return {marks, at: Date.now(), ...(done && date(done.session) && fields(done.closes) ? {completed: done as PortfolioCompletedChange} : {})};
    },
    async exchangeRate(): Promise<Rate> {
      const data = fields(await request("/api/exchange-rate"));
      if (!data || !number(data.rate) || data.rate <= 0 || !moment(data.updatedAt) || !text(data.source)) throw malformed();
      return {kesPerUsd: data.rate, updatedAt: data.updatedAt, source: data.source, stale: data.stale === true};
    },
    async watchlist() {return readWatchlist(await request("/api/account?view=watchlist"));},
    async changeWatchlist(accountId: string, change: WatchlistChange) {return readWatchlist(await request("/api/account", {accountId, ...change}));},
    /** onPart gets what has arrived so far, so a slow source does not hold back the other. */
    async quotes(symbols: string[], onPart?: (quotes: Quotes) => void): Promise<Quotes> {
      const quotes: Quotes = {live: {}, completed: {}, companies: {}};
      if (!symbols.length) return quotes;
      // The live route refuses a whole group over one ticker longer than ten characters.
      const part = async (path: string, asked: string[], read: (data: Fields | null) => void) => {
        const results = await grouped(path, asked);
        for (const result of results) if (result.status === "fulfilled") read(fields(result.value));
        onPart?.({...quotes});
        return results;
      };
      const [live, completed] = await Promise.all([
        part("/api/market/quotes", symbols.filter(symbol => symbol.length <= 10), data => Object.assign(quotes.live, fields(data?.quotes))),
        part("/api/market/display-quotes", symbols, data => {
          for (const [symbol, value] of Object.entries(fields(data?.quotes) ?? {})) {const quote = readCompleted(value); if (quote) quotes.completed[symbol] = quote;}
          Object.assign(quotes.companies, readCompanies(data?.companies));
        }),
      ]);
      const all = [...live, ...completed], failed = all.find(result => result.status === "rejected");
      if (failed && all.every(result => result.status === "rejected")) throw failed.reason;
      return quotes;
    },
    /** Strong companies that moved most: today's while New York is open, otherwise the last completed session's. */
    async strong(now: Date): Promise<Strong> {
      if (marketSessionOpen(now)) {
        const live = fields(await request("/api/market/strong-session-moves").catch(error => {if (error instanceof SignedOut) throw error; return null;}));
        const reading = live?.status === "ok" ? strongLiveCurrent(live.reading as StrongLiveReading, new Date()) : null;
        if (reading) {
          // The live reading carries tickers only. Without names the rows still show, by ticker.
          const named = await companies([...reading.up, ...reading.down].map(row => row.symbol));
          const side = (rows: StrongLiveReading["up"]) => rows.map(row => readListed({...row, ...fields(named[row.symbol])}, "percentChange", {asOf: row.asOf})).filter(present);
          return {up: side(reading.up), down: side(reading.down)};
        }
      }
      const data = fields(await request("/api/app/today")), session = data?.session;
      if (!date(session)) throw malformed();
      const side = (rows: unknown) => list(rows).map(row => readListed(row, "percentChange", {closeDate: session})).filter(present);
      return {up: side(data!.up), down: side(data!.down)};
    },
    /** The website's gainers and losers for the session under way. Outside hours falls back to the last full session. */
    async movers(now: Date): Promise<Movers> {
      const state = marketSessionState(now), query = state === "after-hours" ? "?session=after-hours" : state === "pre-market" || state === "overnight" ? "?session=extended" : "";
      const read = async (path: string) => {
        const data = fields(await request(path));
        if (data?.status !== "ok") throw new ApiError(503, textOrNull(data?.reason) ?? "Movers are unavailable right now. Try again.");
        const side = (rows: unknown) => list(rows).flatMap(value => {
          const row = fields(value), at = [row?.observationAt, data.lastUpdated].find(moment);
          const when = data.session === "last-completed" ? date(data.sessionDate) ? {closeDate: data.sessionDate} : null : at ? {asOf: at} : null;
          const listed = when && readListed(row, "percentChange", when);
          if (!row || !listed || listed.price.price === null || listed.price.changePercent === null) return [];
          // The website hides these too: warrants, likely data errors and multiplied funds.
          const check = {symbol: listed.symbol, name: listed.name, price: listed.price.price, percentChange: listed.price.changePercent, turnover: numberOrNull(row.turnover), securityType: row.securityType === "common-stock" ? "common-stock" as const : undefined};
          return ordinaryMover(check) && !likelyDataError(check) && !isMultipliedFund(check.name) ? [listed] : [];
        });
        return {gainers: side(data.gainers), losers: side(data.losers)};
      };
      if (!query) return read("/api/market-movers");
      const outside = await read("/api/market-movers" + query).catch(error => {if (error instanceof ApiError) return null; throw error;});
      return outside && outside.gainers.length + outside.losers.length ? outside : read("/api/market-movers");
    },
    async ranked(): Promise<Ranked[]> {
      const data = fields(await request("/api/app/ranked")), session = data?.session;
      if (!date(session)) throw malformed();
      return list(data!.rows).flatMap(value => {const row = readListed(value, "change1d", {closeDate: session}); return row ? [{...row, sixMonths: numberOrNull(fields(value)!.r6)}] : [];});
    },
    async search(query: string): Promise<Found[]> {
      const data = fields(await request("/api/market/stock-search?q=" + encodeURIComponent(query)));
      return list(data?.results).flatMap(value => {const row = fields(value); return row && text(row.symbol) && text(row.name) ? [{symbol: row.symbol, name: row.name}] : [];});
    },
    async stock(symbol: string): Promise<AppStock> {
      const data = fields(await request("/api/app/stocks/" + encodeURIComponent(symbol)));
      if (!data || !text(data.symbol) || !text(data.name)) throw malformed();
      const quality = fields(data.quality);
      return {
        symbol: data.symbol, name: data.name, sector: textOrNull(data.sector), marketCap: numberOrNull(data.marketCap), marketCapAsOf: textOrNull(data.marketCapAsOf), session: textOrNull(data.session),
        quality: quality && text(quality.asof) ? {asof: quality.asof, score: numberOrNull(quality.score), stocks: numberOrNull(quality.stocks) ?? 0, pe: numberOrNull(quality.pe), revenueGrowth: numberOrNull(quality.revenueGrowth)} : null,
      };
    },
    async history(symbol: string, kind: "daily" | "intraday", days?: number): Promise<Bar[]> {
      const data = fields(await request(`/api/market/overview-history?symbol=${encodeURIComponent(symbol)}&kind=${kind}${days ? "&days=" + days : ""}`));
      if (!Array.isArray(data?.bars)) throw malformed();
      return data.bars.flatMap(value => {
        const bar = fields(value);
        return bar && text(bar.timestamp) && Number.isFinite(Date.parse(bar.timestamp)) && number(bar.close) && bar.close > 0 ? [{timestamp: bar.timestamp, close: bar.close}] : [];
      });
    },
    async news(symbol: string): Promise<Headline[]> {
      const data = fields(await request("/api/market/symbol-news?symbol=" + encodeURIComponent(symbol)));
      if (!Array.isArray(data?.items)) throw malformed();
      return data.items.flatMap(value => {
        const item = fields(value);
        return item && text(item.id) && text(item.headline) && text(item.publishedAt) ? [{id: item.id, headline: item.headline, publishedAt: item.publishedAt, source: textOrNull(item.source) ?? "", url: text(item.url) && item.url.startsWith("https://") ? item.url : null}] : [];
      });
    },
  };
}
export type Api = ReturnType<typeof createApi>;

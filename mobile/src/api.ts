import type {DisplayQuote} from "@radar/market/display-quote";
import type {Bar} from "./chart";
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
  return {
    async watchlist() {return readWatchlist(await request("/api/account?view=watchlist"));},
    async changeWatchlist(accountId: string, change: WatchlistChange) {return readWatchlist(await request("/api/account", {accountId, ...change}));},
    async quotes(symbols: string[]): Promise<Quotes> {
      const quotes: Quotes = {live: {}, completed: {}, companies: {}};
      if (!symbols.length) return quotes;
      // The live route refuses a whole group over one ticker longer than ten characters.
      const [live, completed] = await Promise.all([grouped("/api/market/quotes", symbols.filter(symbol => symbol.length <= 10)), grouped("/api/market/display-quotes", symbols)]);
      for (const result of live) if (result.status === "fulfilled") Object.assign(quotes.live, fields(fields(result.value)?.quotes));
      for (const result of completed) {
        if (result.status !== "fulfilled") continue;
        const data = fields(result.value);
        for (const [symbol, value] of Object.entries(fields(data?.quotes) ?? {})) {const quote = readCompleted(value); if (quote) quotes.completed[symbol] = quote;}
        for (const [symbol, value] of Object.entries(fields(data?.companies) ?? {})) {const company = fields(value); if (text(company?.name)) quotes.companies[symbol] = {name: company.name, sector: textOrNull(company.sector)};}
      }
      const all = [...live, ...completed], failed = all.find(result => result.status === "rejected");
      if (failed && all.every(result => result.status === "rejected")) throw failed.reason;
      return quotes;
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

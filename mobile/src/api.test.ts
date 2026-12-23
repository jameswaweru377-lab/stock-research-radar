import {beforeEach, expect, it, vi} from "vitest";
import {ApiError, createApi} from "./api";
import {Offline, SignedOut} from "./session";

const session = {accessToken: vi.fn<(refused?: string) => Promise<string>>()};
const fetcher = vi.fn<typeof fetch>();
const api = createApi(session, fetcher);
const site = "https://stock-research-radar.jameswaweru377.workers.dev";
const list = {accountId: "owner", symbols: ["NVDA"], volatileSymbols: []};
const answer = (reply: (url: URL, init: RequestInit) => Response | Promise<Response>) => fetcher.mockImplementation(async (url, init) => reply(new URL(String(url)), init!));
beforeEach(() => {fetcher.mockReset(); session.accessToken.mockReset(); session.accessToken.mockImplementation(async refused => refused ? "new.b.c" : "old.b.c");});

it("signs every request and sends no cookies", async () => {
  answer(() => Response.json(list));
  expect(await api.watchlist()).toEqual(list);
  const [url, init] = fetcher.mock.calls[0]!;
  expect(url).toBe(site + "/api/account?view=watchlist");
  expect(new Headers(init!.headers).get("authorization")).toBe("Bearer old.b.c");
  expect(init!.credentials).toBe("omit");
});
it("sends watchlist changes for the account it read", async () => {
  answer(() => Response.json({...list, volatileSymbols: ["NVDA"]}));
  expect((await api.changeWatchlist("owner", {action: "watchlist-set-category", symbol: "NVDA", category: "volatile"})).volatileSymbols).toEqual(["NVDA"]);
  const init = fetcher.mock.calls[0]![1]!;
  expect(init.method).toBe("POST");
  expect(new Headers(init.headers).get("content-type")).toBe("application/json");
  expect(JSON.parse(String(init.body))).toEqual({accountId: "owner", action: "watchlist-set-category", symbol: "NVDA", category: "volatile"});
});
it("renews a refused token once, then asks for sign-in", async () => {
  answer((_, init) => new Headers(init.headers).get("authorization") === "Bearer new.b.c" ? Response.json(list) : new Response("{}", {status: 401}));
  expect(await api.watchlist()).toEqual(list);
  expect(session.accessToken.mock.calls).toEqual([[], ["old.b.c"]]);
  answer(() => new Response("{}", {status: 401}));
  await expect(api.watchlist()).rejects.toBeInstanceOf(SignedOut);
  expect(fetcher).toHaveBeenCalledTimes(4);
});
it("passes on the server's own message", async () => {
  answer(() => Response.json({error: "Account changed."}, {status: 409}));
  await expect(api.watchlist()).rejects.toMatchObject({constructor: ApiError, status: 409, message: "Account changed."});
  answer(() => new Response("<html>", {status: 503}));
  await expect(api.watchlist()).rejects.toMatchObject({constructor: ApiError, status: 503});
});
it("reports a lost connection and a slow reply as offline", async () => {
  fetcher.mockRejectedValueOnce(new TypeError("Network request failed"));
  await expect(api.watchlist()).rejects.toBeInstanceOf(Offline);
  vi.useFakeTimers();
  try {
    answer((_, init) => new Promise((_resolve, reject) => init.signal!.addEventListener("abort", () => reject(new Error("aborted")))));
    const waiting = expect(api.watchlist()).rejects.toBeInstanceOf(Offline);
    await vi.advanceTimersByTimeAsync(15_000);
    await waiting;
  } finally {vi.useRealTimers();}
});
it.each([{...list, symbols: "NVDA"}, {...list, accountId: 1}, {symbols: [], volatileSymbols: []}, null, "text"])("refuses a malformed watchlist %#", async body => {
  answer(() => Response.json(body));
  await expect(api.watchlist()).rejects.toBeInstanceOf(ApiError);
});

const many = Array.from({length: 65}, (_, i) => "A" + String.fromCharCode(65 + Math.floor(i / 26), 65 + i % 26));
const done = (symbol: string) => ({symbol, price: 10, change: 1, changePercent: 2, date: "2026-12-22", volume: 5, source: "Completed SIP session"});
const prices = (url: URL) => {
  const symbols = url.searchParams.get("symbols")!.split(",");
  return url.pathname.endsWith("display-quotes")
    ? Response.json({status: "ok", quotes: Object.fromEntries(symbols.map(s => [s, done(s)])), companies: Object.fromEntries(symbols.map(s => [s, {name: s + " Inc", sector: null}]))})
    : Response.json({status: "ok", quotes: Object.fromEntries(symbols.map(s => [s, {symbol: s, price: 11}]))});
};
it("loads prices for more than 30 stocks", async () => {
  answer(prices);
  const quotes = await api.quotes(many);
  expect(fetcher).toHaveBeenCalledTimes(6);
  for (const part of [quotes.live, quotes.completed, quotes.companies]) expect(Object.keys(part)).toHaveLength(65);
});
it("keeps the prices it could load", async () => {
  answer(url => url.searchParams.get("symbols")!.includes(many[0]!) ? new Response(null, {status: 503}) : prices(url));
  expect(Object.keys((await api.quotes(many)).live)).toHaveLength(35);
  answer(() => new Response(null, {status: 503}));
  await expect(api.quotes(many)).rejects.toBeInstanceOf(ApiError);
  answer(() => new Response("{}", {status: 401}));
  await expect(api.quotes(many)).rejects.toBeInstanceOf(SignedOut);
});
it("asks for nothing when the list is empty", async () => {
  expect(await api.quotes([])).toEqual({live: {}, completed: {}, companies: {}});
  expect(fetcher).not.toHaveBeenCalled();
});
it("drops a completed price that is not usable", async () => {
  answer(url => url.pathname.endsWith("display-quotes") ? Response.json({status: "ok", quotes: {NVDA: {...done("NVDA"), price: "10"}, AMD: done("AMD")}, companies: {NVDA: {name: 5}}}) : Response.json({status: "ok", quotes: {}}));
  expect(await api.quotes(["NVDA", "AMD"])).toMatchObject({completed: {AMD: done("AMD")}, companies: {}});
});
it("reads stock details and leaves missing figures empty", async () => {
  const stock = {symbol: "NVDA", name: "NVIDIA Corporation", sector: null, marketCap: 4e12, marketCapAsOf: null, session: "2026-12-22", quality: {asof: "2026-11-30", score: 88, stocks: 1500, pe: null, revenueGrowth: 0.6}};
  answer(() => Response.json(stock));
  expect(await api.stock("NVDA")).toEqual(stock);
  answer(() => Response.json({...stock, marketCap: "4e12", quality: null}));
  expect(await api.stock("NVDA")).toMatchObject({marketCap: null, quality: null});
  answer(() => Response.json({name: "x"}));
  await expect(api.stock("NVDA")).rejects.toBeInstanceOf(ApiError);
});
it("reads price history and skips unusable bars", async () => {
  answer(() => Response.json({status: "ok", bars: [{timestamp: "2026-12-21T00:00:00Z", close: 5, open: 4}, {timestamp: "bad", close: 5}, {timestamp: "2026-12-22T00:00:00Z", close: 0}]}));
  expect(await api.history("BRK.B", "daily", 64)).toEqual([{timestamp: "2026-12-21T00:00:00Z", close: 5}]);
  expect(String(fetcher.mock.calls[0]![0])).toBe(site + "/api/market/overview-history?symbol=BRK.B&kind=daily&days=64");
});
it("keeps only secure news links", async () => {
  const item = (id: string, url: unknown) => ({id, headline: "Headline " + id, publishedAt: "2026-12-22T10:00:00Z", source: "Wire", url});
  answer(() => Response.json({status: "ok", items: [item("1", "https://example.com/a"), item("2", "http://example.com"), item("3", "javascript:alert(1)"), item("4", null), {id: "5"}]}));
  expect((await api.news("NVDA")).map(news => news.url)).toEqual(["https://example.com/a", null, null, null]);
});

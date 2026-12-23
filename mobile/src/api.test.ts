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
it("hands over each price source as it arrives", async () => {
  let release = () => {};
  const slow = new Promise<void>(resolve => {release = resolve;}), parts: [number, number][] = [];
  answer(async url => {if (url.pathname.endsWith("/quotes")) await slow; return prices(url);});
  const all = api.quotes(["NVDA"], part => {parts.push([Object.keys(part.live).length, Object.keys(part.completed).length]);});
  await vi.waitFor(() => expect(parts).toEqual([[0, 1]]));
  release();
  await all;
  expect(parts).toEqual([[0, 1], [1, 1]]);
});

const closed = new Date("2026-12-23T09:00:00Z"), regular = new Date("2026-12-22T16:00:00Z"), before = new Date("2026-12-22T12:00:00Z");
const strong = {session: "2026-12-22", up: [{symbol: "LLY", name: "Eli Lilly", price: 1041.3, percentChange: 3.2}], down: [{symbol: "V", name: "Visa", price: null, percentChange: -1}]};
it("shows the saved strong companies, with the live ones only when they can be trusted", async () => {
  const asked: string[] = [];
  answer(url => {asked.push(url.pathname); return Response.json(url.pathname.endsWith("today") ? strong : {status: "ok", reading: {session: "2026-12-21", up: [], down: []}});});
  const saved = {up: [{symbol: "LLY", name: "Eli Lilly", sector: null, price: {price: 1041.3, changePercent: 3.2, asOf: null, closeDate: "2026-12-22", current: false}}], down: [expect.objectContaining({price: expect.objectContaining({price: null, changePercent: null})})]};
  expect(await api.strong(closed)).toEqual(saved);
  expect(asked).toEqual(["/api/app/today"]);
  expect(await api.strong(regular)).toEqual(saved);
  answer(() => Response.json({up: [], down: []}));
  await expect(api.strong(closed)).rejects.toBeInstanceOf(ApiError);
});
const mover = (symbol: string, over = {}) => ({symbol, name: symbol + " Inc. Common Stock", price: 20, percentChange: 9, turnover: 9e7, securityType: "common-stock", ...over});
const board = (over = {}) => ({status: "ok", session: "last-completed", sessionDate: "2026-12-22", lastUpdated: "2026-12-22T21:00:00Z", gainers: [mover("MU")], losers: [], ...over});
it("leaves out the movers the website hides", async () => {
  answer(() => Response.json(board({gainers: [mover("MU"), mover("PENY", {price: 0.4}), mover("ABCW", {name: "Abc Warrants"}), mover("SOXL", {name: "Direxion Daily Semiconductor Bull 3X"}), mover("SPLT", {percentChange: 1500}), mover("NONE", {percentChange: null})]})));
  const {gainers} = await api.movers(new Date("2026-12-20T12:00:00Z"));
  expect(gainers.map(row => row.symbol)).toEqual(["MU"]);
  expect(gainers[0]!.price).toEqual({price: 20, changePercent: 9, asOf: null, closeDate: "2026-12-22", current: false});
});
it("asks for the session under way and falls back to the last full one", async () => {
  answer(() => Response.json(board({session: "pre-market", gainers: [mover("MU", {observationAt: "2026-12-22T11:55:00Z"})]})));
  expect((await api.movers(before)).gainers[0]!.price).toMatchObject({asOf: "2026-12-22T11:55:00Z", closeDate: null});
  expect(String(fetcher.mock.calls[0]![0])).toBe(site + "/api/market-movers?session=extended");
  answer(url => url.search ? Response.json({status: "unavailable", reason: "Not ready."}, {status: 503}) : Response.json(board()));
  expect((await api.movers(before)).gainers[0]!.price.closeDate).toBe("2026-12-22");
  answer(() => Response.json({status: "unavailable", reason: "Not ready."}, {status: 503}));
  await expect(api.movers(before)).rejects.toThrow("Not ready.");
});
it("keeps the ranked order and leaves missing figures empty", async () => {
  answer(() => Response.json({session: "2026-12-22", rows: [{symbol: "B", name: "B Corp", sector: null, price: 5, change1d: null, r6: 0.41}, {symbol: "A", name: "A Corp", sector: "Technology", price: 6, change1d: 1, r6: null}]}));
  expect((await api.ranked()).map(row => [row.symbol, row.price.changePercent, row.sixMonths])).toEqual([["B", null, 0.41], ["A", 1, null]]);
});
it("searches with the text as typed", async () => {
  answer(() => Response.json({status: "ok", results: [{symbol: "T", name: "AT&T Inc.", exchange: "NYSE"}, {name: "x"}], directSymbol: null}));
  expect(await api.search("AT&T")).toEqual([{symbol: "T", name: "AT&T Inc."}]);
  expect(String(fetcher.mock.calls[0]![0])).toBe(site + "/api/market/stock-search?q=AT%26T");
});
it("names today's strong companies while New York is open", async () => {
  vi.useFakeTimers({now: regular});
  try {
    const row = {symbol: "LLY", name: "LLY", price: 1050, percentChange: 2, asOf: "2026-12-22T15:59:00Z", feed: "iex", priorAsOf: "2026-12-21T21:00:00Z"};
    const reading = {session: "2026-12-22", universeSession: "2026-12-21", checkedAt: "2026-12-22T15:59:30Z", total: 9, requested: 9, covered: 9, feeds: ["iex"], up: [row], down: []};
    let named = true;
    answer(url => url.pathname.endsWith("moves") ? Response.json({status: "ok", reading}) : named ? Response.json({companies: {LLY: {name: "Eli Lilly", sector: "Pharma"}}}) : new Response(null, {status: 503}));
    expect((await api.strong(regular)).up).toEqual([{symbol: "LLY", name: "Eli Lilly", sector: "Pharma", price: {price: 1050, changePercent: 2, asOf: "2026-12-22T15:59:00Z", closeDate: null, current: true}}]);
    named = false;
    expect((await api.strong(regular)).up[0]).toMatchObject({name: "LLY", price: {price: 1050}});
  } finally {vi.useRealTimers();}
});
it("reads the newest saved holdings and refuses unusable ones", async () => {
  const day = {day: "2026-12-20", rows: [{account: "Demo", label: "AAA", shares: "1", valueCents: null}], removed: [], updatedAt: "2026-12-20T10:00:00Z"};
  answer(() => Response.json({accountId: "owner", days: [day]}));
  expect(await api.holdings()).toEqual(day);
  expect(fetcher.mock.calls[0]![0]).toBe(site + "/api/account/holdings?view=latest");
  answer(() => Response.json({accountId: "owner", days: []}));
  expect(await api.holdings()).toBeNull();
  answer(() => Response.json({accountId: "owner", days: [{...day, rows: "x"}]}));
  await expect(api.holdings()).rejects.toMatchObject({status: 502});
});
it("reads holding prices and the exchange rate, dropping what is unusable", async () => {
  answer(() => Response.json({status: "ok", marks: {AAA: {price: 5, asOf: "2026-12-22T15:00:00Z"}, BBB: {price: -1}}, completed: {session: "x"}}));
  expect(await api.holdingPrices(["AAA", "BBB"])).toEqual({marks: {AAA: {price: 5, asOf: "2026-12-22T15:00:00Z"}}, at: expect.any(Number)});
  expect(JSON.parse(String(fetcher.mock.calls[0]![1]!.body))).toEqual({symbols: ["AAA", "BBB"]});
  answer(() => Response.json({rate: 129.5, updatedAt: "2026-12-22T00:00:01Z", source: "Example", stale: false}));
  expect(await api.exchangeRate()).toEqual({kesPerUsd: 129.5, updatedAt: "2026-12-22T00:00:01Z", source: "Example", stale: false});
  answer(() => Response.json({rate: 0, updatedAt: "2026-12-22T00:00:01Z", source: "Example"}));
  await expect(api.exchangeRate()).rejects.toMatchObject({status: 502});
});

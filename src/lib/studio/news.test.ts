import { describe, expect, it, vi } from "vitest";
import { classifyNews, createNewsProvider, issuerNameRule, normalizeNews } from "./news";

const now = new Date("2026-11-28T20:00:00Z");
const newsTime = "2026-11-28T19:13:00Z";
const fakeCredentials = () => ({ key: "test-key", secret: "test-secret" });
// Synthetic provider-shaped fixtures, never shown in production.
const rawArticle = (id: number, headline: string, extra: Record<string, unknown> = {}) => ({
  id, headline, author: "Example writer", created_at: newsTime, updated_at: newsTime,
  summary: "Reported development from Abercrombie & Fitch (ANF).", content: "", url: "https://news.example.com/article/" + id,
  images: [], symbols: ["ANF"], source: "Example publisher", ...extra,
});
const payload = (news: unknown[], nextPage: string | null = null) => ({ news, next_page_token: nextPage });

describe("news review classification", () => {
  it.each([
    ["Company CEO announces retirement", "leadership", true],
    ["Board names a new chief financial officer", "leadership", true],
    ["Company CEO discusses economic outlook", "leadership", false],
    ["Company CEO says FDA rejected the treatment", "regulatory", true],
    ["Company CEO discusses quarterly earnings after company posts revenue", "earnings", true],
    ["Company CEO confirms a major data breach", "corporate", true],
    ["Company reports ransomware attack", "corporate", true],
    ["Company says its systems were hacked", "corporate", true],
    ["FDA approves treatment for cancer", "regulatory", true],
    ["NVIDIA Faces New U.S. Export Controls and Regional Market Shifts", "regulatory", true],
    ["Government imposes new trade restrictions on chip sales", "regulatory", true],
    ["Analysts discuss export controls", "regulatory", false],
    ["Phase 3 trial met its primary endpoint", "regulatory", true],
    ["Company fails pivotal clinical trial", "regulatory", true],
    ["Company announces clinical trial results", "regulatory", true],
    ["SEC opens fraud investigation into company", "regulatory", true],
    ["Company reports quarterly earnings, revenue growth", "earnings", true],
    ["Company cuts full-year guidance", "earnings", true],
    ["What to watch before this week's earnings report", "earnings", false],
    ["Company agrees to acquire rival", "corporate", true],
    ["Company files for chapter 11 bankruptcy", "corporate", true],
    ["Company announces secondary share offering", "corporate", true],
    ["Company stock among acquisitions analysts would like to see", "corporate", false],
    ["Federal Reserve weighs interest-rate policy", "market", false],
    ["Company shares climb ahead of weekend", "other", false],
  ])("classifies %s without assigning price sentiment", (headline, category, material) => {
    expect(classifyNews(headline)).toEqual({ category, material });
  });
});

describe("finding a company by its own name", () => {
  it.each([
    ["Micron Technology Inc", "Micron Technology Reports Record First-Quarter Fiscal 2027 Results", true],
    ["EQT Corp", "EQT Corporation Agrees to Acquire Range Resources Corporation", true],
    ["EQT Corp", "Equity markets rise", false],
    ["Advanced Micro Devices", "Advanced Micro Devices shares rally", true],
    ["American Express Co", "American Airlines falls", false],
    ["Apple Inc.", "Pineapple sales rise", false],
  ])("%s in %s", (name, headline, found) => {
    expect(issuerNameRule(name)?.test(headline) ?? false).toBe(found);
  });
});

describe("headlines that only sound material", () => {
  it.each([
    "J.P. Morgan Asset Management Releases 2026 Not-for-Profit Healthcare Investment Survey",
    "Microsoft Issues Security Guidance on Agentic AI Cyberattacks",
    "Company shares tips to protect against ransomware attacks",
  ])("does not pause a ranking for %s", headline => {
    expect(classifyNews(headline).material).toBe(false);
  });
});

describe("provider news normalization", () => {
  it("deduplicates, filters tagged symbols and preserves source and publication dates", () => {
    const output = normalizeNews(payload([
      rawArticle(1, "Company reports earnings", { created_at: "2026-11-27T15:00:00Z", symbols: ["ANF", "AAPL", "ANF"] }),
      rawArticle(1, "Duplicate article", { created_at: "2026-11-27T15:00:00Z" }),
      rawArticle(2, "FDA approves treatment", { symbols: ["EXEL"] }),
      rawArticle(3, "Unrelated company announces deal", { symbols: ["TSLA"] }),
    ]), ["ANF", "EXEL"], now);
    expect(output.status).toBe("ok");
    expect(output.reason).toMatch(/delay.*unknown|unknown.*delay/i);
    expect(output.reason).toMatch(/50 articles/i);
    expect(output.items.map(article => article.id)).toEqual(["2", "1"]);
    expect(output.items[1]).toMatchObject({ publishedAt: "2026-11-27T15:00:00Z", source: "Example publisher", symbols: ["ANF"], category: "earnings", material: true, url: "https://news.example.com/article/1" });
  });

  it("drops an unrelated ticker-tagged non-material headline and retains uncertain material events for review", () => {
    const output = normalizeNews(payload([
      rawArticle(1, "Exel Composites Plc: Notification of Major Shareholding", { symbols: ["EXEL"], summary: "Exel Composites plc release." }),
      rawArticle(2, "NVIDIA Faces New U.S. Export Controls", { symbols: ["NVDA"], summary: "New rules may affect NVIDIA." }),
      rawArticle(3, "CEO resigns", { symbols: ["EXEL"], summary: "Unidentified issuer." }),
    ]), ["EXEL", "NVDA"], now);
    expect(output.items.map(item => item.id)).toEqual(["2", "3"]);
    expect(output.items[0]).toMatchObject({ material: true, category: "regulatory", unconfirmedSymbols: [] });
    expect(output.items[1]).toMatchObject({ material: true, unconfirmedSymbols: ["EXEL"] });
    expect(output.reason).toMatch(/issuer.*corroborat/i);
  });

  it("does not create unsafe links, markup or full article content", () => {
    const output = normalizeNews(payload([
      rawArticle(1, "<b>Abercrombie & Fitch reports earnings</b>", { summary: "<script>secret()</script><em>Results</em> &amp; guidance", url: "javascript:alert(1)", content: "Never display this full text" }),
      rawArticle(2, "Company update", { url: "https://user:pass@news.example.com/stealth" }),
    ]), ["ANF"], now);
    expect(output.items[0]).toMatchObject({ headline: "Abercrombie & Fitch reports earnings", summary: "Results & guidance", url: null });
    expect(output.items[1].url).toBeNull();
    expect(JSON.stringify(output)).not.toContain("Never display this full text");
  });

  it("rejects invalid or future timestamps, and distinguishes entirely stale data from no results", () => {
    const invalid = normalizeNews(payload([
      rawArticle(1, "Fake time", { created_at: "2026-02-30T12:00:00Z" }),
      rawArticle(2, "Future event", { created_at: "2026-11-28T20:10:00Z" }),
      rawArticle(3, "Ambiguous local time", { created_at: "2026-11-28T18:00:00" }),
    ]), ["ANF"], now);
    expect(invalid.status).toBe("unavailable");
    expect(invalid.items).toEqual([]);
    const stale = normalizeNews(payload([rawArticle(4, "Outdated event", { created_at: "2026-11-24T19:59:59Z" })]), ["ANF"], now);
    expect(stale.status).toBe("unavailable");
    expect(stale.reason).toMatch(/older|outside|stale/i);
    expect(stale.items).toEqual([]);
    const empty = normalizeNews(payload([]), ["ANF"], now);
    expect(empty).toMatchObject({ status: "ok", items: [] });
    expect(empty.reason).toMatch(/no matching/i);
  });

  it("reports a bounded page, rather than asserting that all news was checked", () => {
    const bounded = normalizeNews(payload([rawArticle(1, "Company update")], "more-results"), ["ANF"], now);
    expect(bounded.status).toBe("ok");
    expect(bounded.reason).toMatch(/limited|additional|page/i);
    expect(normalizeNews({ unrelated: [] }, ["ANF"], now).status).toBe("unavailable");
  });
});

describe("bounded authenticated feed", () => {
  it("requests only the 72-hour fixed symbol window and permitted latest data with no article body", async () => {
    const fetcher = vi.fn(async (url: URL | RequestInfo, init?: RequestInit) => {
      const requestUrl = new URL(String(url));
      expect(requestUrl.origin + requestUrl.pathname).toBe("https://data.alpaca.markets/v1beta1/news");
      expect(requestUrl.searchParams.get("symbols")).toBe("ANF,EXEL");
      expect(requestUrl.searchParams.get("start")).toBe("2026-11-25T20:00:00.000Z");
      expect(requestUrl.searchParams.get("end")).toBeNull();
      expect(requestUrl.searchParams.get("limit")).toBe("50");
      expect(requestUrl.searchParams.get("sort")).toBe("desc");
      expect(requestUrl.searchParams.get("include_content")).toBe("false");
      expect(new Headers(init?.headers).get("APCA-API-KEY-ID")).toBe("test-key");
      expect(new Headers(init?.headers).get("APCA-API-SECRET-KEY")).toBe("test-secret");
      expect(init?.redirect).toBe("manual");
      return Response.json(payload([rawArticle(42, "Company CEO resigns")]));
    });
    const provider = createNewsProvider(fetcher, fakeCredentials);
    const result = await provider(["EXEL", "anf", "ANF"], now);
    expect(result).toMatchObject({ status: "ok", source: "Alpaca News", retrievedAt: now.toISOString() });
    expect(result.items[0]).toMatchObject({ material: true, category: "leadership" });
    const before = await provider(["ANF", "EXEL"], new Date("2026-11-28T20:00:59Z"));
    expect(before.retrievedAt).toBe(now.toISOString());
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("fails closed without credentials or when the request is malformed, without using the network", async () => {
    const fetcher = vi.fn(async () => Response.json(payload([])));
    const provider = createNewsProvider(fetcher, () => null);
    expect(await provider(["ANF"], now)).toMatchObject({ status: "unavailable", items: [], retrievedAt: null });
    const active = createNewsProvider(fetcher, fakeCredentials);
    expect(await active(["*"], now)).toMatchObject({ status: "unavailable", items: [] });
    expect(await active(Array.from({ length: 16 }, (_, i) => "S" + i), now)).toMatchObject({ status: "unavailable", items: [] });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("allows the complete 15-symbol tracked universe", async () => {
    const fetcher = vi.fn(async () => Response.json(payload([])));
    const provider = createNewsProvider(fetcher, fakeCredentials);
    expect((await provider(Array.from({ length: 15 }, (_, i) => "S" + i), now)).status).toBe("ok");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("rejects stale response timestamps and does not extend an older response's five-minute freshness", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json(payload([rawArticle(1, "Company CEO resigns")]), { headers: { date: "Sat, 28 Nov 2026 19:56:00 GMT" } }))
      .mockResolvedValueOnce(Response.json(payload([rawArticle(1, "Company CEO resigns")]), { headers: { date: "Sat, 28 Nov 2026 19:56:00 GMT" } }));
    const provider = createNewsProvider(fetcher, fakeCredentials);
    expect((await provider(["ANF"], now)).retrievedAt).toBe("2026-11-28T19:56:00.000Z");
    const result = await provider(["ANF"], new Date("2026-11-28T20:01:01Z"));
    expect(result.status).toBe("unavailable");
    expect(result.reason).toMatch(/stale/i);
    expect(result.items).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("coalesces concurrent requests and does not retry or expose rejection response bodies", async () => {
    let release!: (response: Response) => void;
    const fetcher = vi.fn(() => new Promise<Response>(resolve => { release = resolve; }));
    const provider = createNewsProvider(fetcher, fakeCredentials);
    const first = provider(["ANF"], now);
    const second = provider(["ANF"], now);
    release(new Response("Provider response contains private credentials", { status: 403 }));
    const results = await Promise.all([first, second]);
    expect(results[0]).toMatchObject({ status: "unavailable", items: [] });
    expect(results[0].reason).toMatch(/access|entitlement/i);
    expect(JSON.stringify(results)).not.toMatch(/private credentials|test-secret/);
    expect(results[0]).toEqual(results[1]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("refreshes after one minute and never reuses stale prior successes on provider failure", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json(payload([rawArticle(1, "FDA approves a treatment")])))
      .mockResolvedValueOnce(new Response("too many requests", { status: 429 }));
    const provider = createNewsProvider(fetcher, fakeCredentials);
    expect((await provider(["ANF"], now)).items).toHaveLength(1);
    const failed = await provider(["ANF"], new Date("2026-11-28T20:01:00Z"));
    expect(failed.status).toBe("unavailable");
    expect(failed.items).toEqual([]);
    expect(failed.reason).toMatch(/rate limit/i);
    expect(fetcher).toHaveBeenCalledTimes(2);
    const backoff=await provider(["ANF"],new Date("2026-11-28T20:02:00Z"));
    expect(backoff.status).toBe("unavailable");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("returns unavailable on network exceptions or oversized response bodies", async () => {
    const failed = createNewsProvider(async () => { throw new Error("private network detail"); }, fakeCredentials);
    const result = await failed(["ANF"], now);
    expect(result).toMatchObject({ status: "unavailable", items: [] });
    expect(result.reason).not.toMatch(/private network detail/);
    const oversized = createNewsProvider(async () => new Response("x".repeat(1_100_000)), fakeCredentials);
    expect((await oversized(["ANF"], now)).status).toBe("unavailable");
  });
});

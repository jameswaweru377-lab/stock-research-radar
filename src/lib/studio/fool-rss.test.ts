import { describe, expect, it, vi } from "vitest";
import { createFoolReader, parseFoolFeed } from "./fool-rss";
const now = new Date("2026-12-19T18:10:00Z");
const article = (title = "Example &amp; company headline", link = "https://www.fool.com/investing/example/?source=rss", date = "Sat, 19 Dec 2026 13:05:02 -0500") => `<item><title>${title}</title><link>${link}</link><pubDate>${date}</pubDate><description>NOT RETAINED</description><content:encoded>NOT RETAINED</content:encoded><category domain="https://www.fool.com/stocks/NASDAQ">NVDA</category><category domain="https://www.fool.com/topic">investing</category></item>`;
const feed = (items = "") => `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel>${items}</channel></rss>`;
describe("Motley Fool RSS reader", () => {
  it("extracts only article metadata, decodes entities and uses explicit ticker categories", () => {
    expect(parseFoolFeed(feed(article()), now)).toEqual([{ headline: "Example & company headline", url: "https://www.fool.com/investing/example/?source=rss", publishedAt: "2026-12-19T18:05:02.000Z", symbols: ["NVDA"] }]);
  });
  it("deduplicates links and rejects non-publisher URLs, future and stale articles", () => {
    expect(parseFoolFeed(feed(article() + article("Duplicate", "https://www.fool.com/investing/example/?source=another") + article("Bad", "https://evil.example/investing/") + article("Future", "https://www.fool.com/investing/future", "Sun, 20 Dec 2026 13:05:02 -0500") + article("Old", "https://www.fool.com/investing/old", "Mon, 14 Dec 2026 13:05:02 -0500")), now)).toHaveLength(1);
  });
  it("distinguishes empty RSS from invalid, unsupported encoding and unusable entries", () => {
    expect(parseFoolFeed(feed(), now)).toEqual([]);
    for (const xml of ["", "<html>error</html>", feed().replace("utf-8", "iso-8859-1"), "<!DOCTYPE rss>" + feed(), feed(article("Bad", "javascript:alert(1)"))]) expect(() => parseFoolFeed(xml, now)).toThrow();
  });
  it("coalesces requests and caches for ten minutes", async () => {
    const fetcher = vi.fn(async () => new Response(feed(article())));
    const read = createFoolReader(fetcher);
    const [first, second] = await Promise.all([read(now), read(now)]);
    expect(first.status).toBe("ok");
    expect(second).toEqual(first);
    await read(new Date(now.valueOf() + 60_000));
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("fails gracefully and backs off when the provider is unavailable", async () => {
    const fetcher = vi.fn(async () => new Response("not logged", { status: 429 }));
    const report = vi.fn();
    const read = createFoolReader(fetcher, report);
    expect((await read(now)).status).toBe("unavailable");
    await read(new Date(now.valueOf() + 60_000));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(report.mock.calls).toEqual([[{ reason: "upstream_http", status: 429 }]]);
  });

  it.each([
    ["redirect", () => Response.redirect("https://example.com/never-follow", 302), { reason: "redirect", status: 302 }],
    ["invalid_body", () => new Response("do not log", { headers: { "Content-Length": "3000000" } }), { reason: "invalid_body" }],
    ["invalid_feed", () => new Response("<html>do not log</html>"), { reason: "invalid_feed" }],
    ["fetch_failed", () => { throw new Error("do not log"); }, { reason: "fetch_failed" }],
  ] as const)("reports only a fixed diagnostic for %s", async (_name, response, expected) => {
    const report = vi.fn();
    const read = createFoolReader(async () => response(), report);
    expect((await read(now)).status).toBe("unavailable");
    expect(report.mock.calls).toEqual([[expected]]);
  });

  it("reports a timeout when the request signal aborts", async () => {
    const aborted = AbortSignal.abort();
    vi.stubGlobal("AbortSignal", { timeout: () => aborted });
    const report = vi.fn();
    try {
      const read = createFoolReader(async (_url, options) => {
        options?.signal?.throwIfAborted();
        return new Response(feed());
      }, report);
      expect((await read(now)).status).toBe("unavailable");
      expect(report.mock.calls).toEqual([[{ reason: "timeout" }]]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

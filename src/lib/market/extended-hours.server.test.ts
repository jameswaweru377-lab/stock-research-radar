import { afterEach, describe, expect, it, vi } from "vitest";
import { readExtendedHours } from "./extended-hours.server";

const window = { session: "2026-12-21", premarket: null, start: "2026-12-21T00:00:00.000Z", end: "2026-12-22T02:00:00.000Z" };
const bar = (t: string, c = 141) => ({ t, o: c, h: c, l: c, c, v: 100 });

describe("extended-hours history for the busiest stocks", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("follows the provider's next pages instead of failing past 2,000 bars", async () => {
    vi.stubEnv("ALPACA_API_KEY", "key"); vi.stubEnv("ALPACA_API_SECRET", "secret");
    const fetcher = vi.fn(async (url: URL) => url.searchParams.get("page_token") === "p2"
      ? Response.json({ bars: [bar("2026-12-21T21:10:00Z", 141.6)], next_page_token: null })
      : Response.json({ bars: [bar("2026-12-21T21:05:00Z", 141.5)], next_page_token: "p2" }));
    const reading = await readExtendedHours("NVDA", window, fetcher as unknown as typeof fetch);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(reading.bars.map(b => b.close)).toEqual([141.5, 141.6]);
  });
  it("still refuses an endless history rather than showing part of it", async () => {
    vi.stubEnv("ALPACA_API_KEY", "key"); vi.stubEnv("ALPACA_API_SECRET", "secret");
    const fetcher = vi.fn(async () => Response.json({ bars: [bar("2026-12-21T21:05:00Z")], next_page_token: "more" }));
    await expect(readExtendedHours("NVDA", window, fetcher as unknown as typeof fetch)).rejects.toMatchObject({ status: 502 });
    expect(fetcher).toHaveBeenCalledTimes(4);
  });
});

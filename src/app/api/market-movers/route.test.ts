import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ live: vi.fn(), page: vi.fn() }));
vi.mock("../../../lib/private-session", () => ({ accessCookie: "a", ownerFor: async () => "me", privateEnabled: () => true }));
vi.mock("../../../lib/market/extended-movers.server", () => ({ getExtendedMovers: mocks.live }));
vi.mock("../../../lib/market/extended-listings.server", () => ({ readExtendedPage: mocks.page }));
vi.mock("../../../lib/market/mover-windows.server", () => ({ withMoverWindows: async (x: unknown) => x }));
vi.mock("../../../lib/market/listing-snapshot.server", () => ({ readListingFacts: async () => null }));
import { GET } from "./route";

const row = (symbol: string, change: number) => ({ symbol, name: symbol, price: 10, regularClose: 9, change, volume: 5, dollarVolume: 50, lastBar: "2026-12-17T05:15:00Z" });
const page = (session: string) => async (_: string, raw: { quick: string }) => ({ status: "ok", session, asOf: "2026-12-17T05:15:00Z", retrievedAt: "2026-12-17T05:31:00Z", total: 1, symbolsWithTrades: 1, rows: [raw.quick === "gainers" ? row("UP", 5) : row("DOWN", -5)] });
const ask = async () => (await GET(new Request("https://radar.test/api/market-movers?session=extended"))).json();
beforeEach(() => { vi.useFakeTimers({ now: new Date("2026-12-17T05:40:00Z") }); mocks.live.mockResolvedValue({ status: "unavailable", gainers: [], losers: [] }); });
afterEach(() => vi.useRealTimers());

it("shows the saved overnight list, with its own source and time, when the live scan is empty", async () => {
  mocks.page.mockImplementation(page("2026-12-17"));
  expect(await ask()).toMatchObject({ status: "ok", session: "overnight", source: "Saved overnight listings, 15 min delay", lastUpdated: "2026-12-17T05:15:00Z", gainers: [{ symbol: "UP" }], losers: [{ symbol: "DOWN" }] });
});
it("never shows another night's list as this one", async () => {
  mocks.page.mockImplementation(page("2026-12-16"));
  expect((await ask()).status).toBe("unavailable");
});

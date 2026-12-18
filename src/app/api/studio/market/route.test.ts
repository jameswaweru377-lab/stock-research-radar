import { expect, it, vi } from "vitest";
const { getMarketRegime } = vi.hoisted(() => ({ getMarketRegime: vi.fn() }));
vi.mock("@/lib/studio/snapshot", () => ({ getMarketRegime }));
import { GET } from "./route";

it("returns the market regime figures without the full studio snapshot", async () => {
  getMarketRegime.mockResolvedValueOnce({ market: { benchmark: "SPY" }, companies: [] });
  const response = await GET();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ market: { benchmark: "SPY" }, companies: [] });
});
it("answers 503 instead of throwing when the data cannot be built", async () => {
  getMarketRegime.mockRejectedValueOnce(new Error("boom"));
  expect((await GET()).status).toBe(503);
});

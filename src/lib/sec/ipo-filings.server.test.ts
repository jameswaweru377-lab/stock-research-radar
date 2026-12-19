import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: () => unknown) => fn }));
import { fetchSecIpos } from "./ipo-filings.server";

const ua = "Stock Research Radar research@radar-owner.org";
describe("fetchSecIpos", () => {
  it("searches the last 14 days of 424B4 filings and keeps first offerings", async () => {
    const urls: string[] = [];
    const fetcher = async (url: string) => {
      urls.push(url);
      if (url.startsWith("https://efts.sec.gov/")) return Response.json({ hits: { hits: [
        { _source: { ciks: ["0001973276"], display_names: ["LIS Technologies Inc  (LIS)  (CIK 0001973276)"], file_date: "2026-12-17", adsh: "0001493152-26-057152" } },
        { _source: { ciks: ["0001554818"], display_names: ["AUDDIA INC.  (AUUD)  (CIK 0001554818)"], file_date: "2026-12-16", adsh: "0001683168-26-009591" } }] } });
      const lis = url.includes("0001973276");
      return Response.json({ cik: 1, name: "x", tickers: [lis ? "LIS" : "AUUD"], exchanges: ["Nasdaq"], filings: { recent: lis ? { form: ["424B4", "S-1"], filingDate: ["2026-12-17", "2026-09-01"] } : { form: ["424B4", "10-K"], filingDate: ["2026-12-16", "2026-03-31"] } } });
    };
    const result = await fetchSecIpos(new Date("2026-12-19T10:00:00Z"), ua, fetcher);
    expect(result.status).toBe("ok");
    expect(result.rows.map(r => r.symbol)).toEqual(["LIS"]);
    const search = new URL(urls[0]);
    expect([search.searchParams.get("forms"), search.searchParams.get("startdt"), search.searchParams.get("enddt")]).toEqual(["424B4", "2026-12-05", "2026-12-19"]);
  });
  it("makes no request without SEC contact details", async () => {
    const fetcher = vi.fn();
    expect((await fetchSecIpos(new Date(), undefined, fetcher)).status).toBe("unavailable");
    expect(fetcher).not.toHaveBeenCalled();
  });
});

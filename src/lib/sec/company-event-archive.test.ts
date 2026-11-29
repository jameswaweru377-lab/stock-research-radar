import { describe, expect, it, vi } from "vitest";
import { getCompanyEventArchive } from "./company-event-archive";

const config = { url: "https://test.supabase.co", publishableKey: "test-key", token: "test-token" };
const event = { accession: "0000320193-26-000001", form: "8-K", accepted_at: "2026-11-01T15:30:00Z", items: ["2.02"] };

describe("Company event archive", () => {
  it("returns validated issuer reports", async () => {
    const fetcher = vi.fn(async () => Response.json([event]));
    await expect(getCompanyEventArchive("0000320193", config, fetcher)).resolves.toEqual({ status: "ok", filings: [event] });
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it("accepts foreign issuer current and annual reports", async () => {
    const filings = [{ ...event, form: "6-K/A", items: ["foreign-report"] },
      { ...event, form: "40-F", items: ["foreign-annual"] }];
    await expect(getCompanyEventArchive("0000320193", config, async () => Response.json(filings)))
      .resolves.toEqual({ status: "ok", filings });
  });
  it("distinguishes empty coverage from an invalid response", async () => {
    await expect(getCompanyEventArchive("0000320193", config, async () => Response.json([])))
      .resolves.toMatchObject({ status: "ok", filings: [] });
    await expect(getCompanyEventArchive("0000320193", config, async () => Response.json([{ ...event, items: ["9.01"] }])))
      .resolves.toMatchObject({ status: "unavailable" });
    await expect(getCompanyEventArchive("0000320193", config, async () => new Response(" ".repeat(17_000))))
      .resolves.toMatchObject({ status: "unavailable" });
  });
});

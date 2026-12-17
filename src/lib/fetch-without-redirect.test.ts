import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { fetchWithoutRedirect } from "./fetch-without-redirect";

describe("portable fail-closed credential requests", () => {
  it("uses manual redirect mode on Workers while retaining request options", async () => {
    const response = new Response("ok");
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response);
    expect(await fetchWithoutRedirect("https://example.test/token", {
      method: "POST", cache: "no-store", headers: { Authorization: "Bearer testing-only" }, body: "{}",
    }, fetcher)).toBe(response);
    expect(fetcher).toHaveBeenCalledExactlyOnceWith("https://example.test/token", {
      method: "POST", cache: "no-store", headers: { Authorization: "Bearer testing-only" }, body: "{}", redirect: "manual",
    });
  });
  it.each([301, 302, 303, 307, 308])("rejects redirect status %i without a second request", async status => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, {
      status, headers: { Location: "https://untrusted.example.test" },
    }));
    await expect(fetchWithoutRedirect("https://example.test/token", {}, fetcher)).rejects.toThrow("Upstream redirects are not accepted");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("passes HTTP errors back to the caller for safe handling", async () => {
    const response = new Response(null, { status: 401 });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response);
    expect(await fetchWithoutRedirect("https://example.test/user", {}, fetcher)).toBe(response);
  });
  it("is used instead of redirect error mode in server code, which Cloudflare Workers reject before sending", () => {
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
      entry.isDirectory() ? files(join(dir, entry.name)) : /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [join(dir, entry.name)] : []);
    const offenders = ["src/lib", "src/app/api", "workers"].flatMap(files)
      .filter(file => /redirect\s*:\s*["']error["']/.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });
});

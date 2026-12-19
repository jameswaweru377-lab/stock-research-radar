import { expect, it, vi } from "vitest";
import { loadTopStorySelection } from "./top-story-fallback";

const primary = { headline: "Primary headline", symbol: "AAA" };
const headline = {
  headline: "Example editorial headline",
  url: "https://www.fool.com/investing/example/",
  publishedAt: "2026-12-19T12:00:00Z",
};
const mockFetch = () => vi.fn<typeof fetch>();
const signal = new AbortController().signal;

it("uses the primary story without requesting the optional feed", async () => {
  const request = mockFetch().mockResolvedValueOnce(Response.json({ status: "ok", story: primary }));
  expect(await loadTopStorySelection(["AAA"], signal, request)).toEqual({ kind: "primary", story: primary });
  expect(request).toHaveBeenCalledTimes(1);
});

it("uses only the first eligible headline when the primary returns no story", async () => {
  const request = mockFetch()
    .mockResolvedValueOnce(Response.json({ status: "ok", story: null }))
    .mockResolvedValueOnce(Response.json({ status: "ok", items: [{ ...headline, symbols: ["AAA"], description: "Not rendered" }, { ...headline, headline: "Older headline" }] }));
  expect(await loadTopStorySelection([], signal, request)).toEqual({ kind: "motley-fool", article: headline });
  expect(request).toHaveBeenNthCalledWith(2, "/api/account/research/fool-rss", expect.objectContaining({ signal, credentials: "same-origin" }));
});

it.each([{ status: "disabled" }, { status: "unavailable" }, { status: "ok", items: [] }])(
  "keeps the ordinary empty state for %j",
  async (feed) => {
    const request = mockFetch()
      .mockResolvedValueOnce(Response.json({ status: "ok", story: null }))
      .mockResolvedValueOnce(Response.json(feed));
    expect(await loadTopStorySelection([], signal, request)).toEqual({ kind: "empty" });
  },
);

it("does not treat a failed primary request as a missing story", async () => {
  const request = mockFetch().mockResolvedValueOnce(Response.json({ status: "unavailable" }, { status: 503 }));
  expect(await loadTopStorySelection([], signal, request)).toBeUndefined();
  expect(request).toHaveBeenCalledTimes(1);
});

it("keeps the empty state if the optional request fails", async () => {
  const request = mockFetch()
    .mockResolvedValueOnce(Response.json({ status: "ok", story: null }))
    .mockRejectedValueOnce(new Error("network unavailable"));
  expect(await loadTopStorySelection([], signal, request)).toEqual({ kind: "empty" });
});

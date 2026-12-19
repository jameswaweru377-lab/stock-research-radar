import type { FoolFeed } from "./fool-rss";
import type { TopStory } from "./top-story";

type EditorialArticle = Pick<FoolFeed["items"][number], "headline" | "url" | "publishedAt">;
export type TopStorySelection =
  | { kind: "primary"; story: TopStory }
  | { kind: "motley-fool"; article: EditorialArticle }
  | { kind: "empty" };

/** Keep primary precedence and let the existing owner-only RSS route enforce its opt-in. */
export async function loadTopStorySelection(
  watchlist: readonly string[],
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<TopStorySelection | undefined> {
  const options = { method: "POST", credentials: "same-origin", cache: "no-store", signal } as const;
  try {
    const response = await request("/api/account/research/top-story", {
      ...options,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ watchlist: watchlist.slice(0, 40) }),
    });
    const data = response.ok ? await response.json() as { status?: string; story?: TopStory | null } : null;
    if (signal.aborted || data?.status !== "ok" || data.story === undefined) return;
    if (data.story) return { kind: "primary", story: data.story };
  } catch {
    return; // Provider failure is not a confirmed "no story" result.
  }

  try {
    const response = await request("/api/account/research/fool-rss", options);
    const feed = response.ok ? await response.json() as FoolFeed | null : null;
    if (signal.aborted) return;
    const first = feed?.status === "ok" ? feed.items?.[0] : undefined;
    if (first && typeof first.headline === "string" && typeof first.url === "string" &&
        Number.isFinite(Date.parse(first.publishedAt))) {
      const { headline, url, publishedAt } = first;
      return { kind: "motley-fool", article: { headline, url, publishedAt } };
    }
  } catch {
    if (signal.aborted) return;
  }
  return { kind: "empty" };
}

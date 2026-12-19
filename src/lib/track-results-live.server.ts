import {REPO} from "./research-runs-github";
import type {SavedResult} from "./track-record";
/** Card texts that finished test runs publish to the research-results branch (see scripts/publish-card.sh). Public data, no secrets. */
const KEYS = ["drift", "highs", "insider", "calm"] as const;
export async function liveResults(fetchImpl: typeof fetch = fetch): Promise<Record<string, SavedResult>> {
  const out: Record<string, SavedResult> = {};
  await Promise.all(KEYS.map(async (key) => {
    try {
      const response = await fetchImpl(`https://raw.githubusercontent.com/${REPO}/research-results/cards/${key}.json`, { signal: AbortSignal.timeout(4000), cf: { cacheTtl: 300, cacheEverything: true } } as RequestInit);
      if (!response.ok) return;
      const body = await response.text();
      const value: unknown = body.length < 20_000 ? JSON.parse(body) : null;
      if (value && typeof value === "object" && !Array.isArray(value)) Object.assign(out, value);
    } catch { /* offline or not published yet: the committed results still show */ }
  }));
  return out;
}

import "server-only";
import { unstable_cache } from "next/cache";
import { createSecClient, isSecUserAgentConfigured, type SecFetch } from "./client";
import { firstOffering, readProspectusHits, type SecIpo } from "./ipo-filings";

export type SecIpoResult = { status: "ok" | "partial" | "unavailable"; rows: SecIpo[]; retrievedAt: string | null };
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Priced US IPOs from EDGAR final prospectuses (Form 424B4) filed in the last 14 days. About one search and up to 25 company lookups. */
export async function fetchSecIpos(now: Date, userAgent = process.env.SEC_USER_AGENT, fetcher: SecFetch = fetch): Promise<SecIpoResult> {
  if (!userAgent || !isSecUserAgentConfigured(userAgent)) return { status: "unavailable", rows: [], retrievedAt: null };
  try {
    const client = createSecClient(userAgent, fetcher);
    const hits = readProspectusHits(await client.searchFilings("424B4", iso(now.valueOf() - 14 * 86_400_000), iso(now.valueOf()))).slice(0, 25);
    const rows: SecIpo[] = []; let missed = 0;
    for (const hit of hits) {
      try { const row = firstOffering(hit, await client.getSubmissions(hit.cik)); if (row) rows.push(row); } catch { missed++; }
    }
    rows.sort((a, b) => b.filed.localeCompare(a.filed));
    return { status: missed ? "partial" : "ok", rows, retrievedAt: now.toISOString() };
  } catch { return { status: "unavailable", rows: [], retrievedAt: null }; }
}

/** One SEC read per UTC day, shared through the Next data cache. */
export async function getSecIpos(now = new Date()): Promise<SecIpoResult> {
  if (process.env.NODE_ENV === "test") return fetchSecIpos(now);
  // A failed read throws so the cache keeps nothing and the next visit tries again.
  const load = async () => { const result = await fetchSecIpos(now); if (result.status === "unavailable") throw Error("SEC unavailable"); return result; };
  try { return await unstable_cache(load, ["sec-ipos-v1", iso(now.valueOf())], { revalidate: 86_400 })(); }
  catch { return { status: "unavailable", rows: [], retrievedAt: null }; }
}

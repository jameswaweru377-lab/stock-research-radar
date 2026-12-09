/** Owner-only diagnostic for the Alpaca credentials configured on the deployed server. */
export type FeedProbeStatus = "available" | "not-entitled" | "unauthorized" | "rate-limited" | "no-bar" | "unavailable" | "not-configured";
export type FeedProbe = { status: FeedProbeStatus; latestBarAt: string | null; ageSeconds: number | null };
export type AlpacaFeedHealth = {
  status: "ready" | "not-configured";
  checkedAt: string;
  iex: FeedProbe;
  sip: FeedProbe;
  corporateActions: FeedProbe;
};
type Dependencies = {
  env?: Record<string, string | undefined>;
  fetcher?: typeof fetch;
  clock?: () => Date;
};
const unavailable = (status: FeedProbeStatus): FeedProbe => ({ status, latestBarAt: null, ageSeconds: null });
async function probe(feed: "iex" | "sip", key: string, secret: string, fetcher: typeof fetch, now: Date): Promise<FeedProbe> {
  const url = new URL("https://data.alpaca.markets/v2/stocks/bars/latest");
  url.searchParams.set("symbols", "AAPL");
  url.searchParams.set("feed", feed);
  url.searchParams.set("currency", "USD");
  try {
    const response = await fetcher(url, {
      method: "GET",
      headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret, Accept: "application/json" },
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      if (response.status === 401) return unavailable("unauthorized");
      if (response.status === 403 || response.status === 422) return unavailable("not-entitled");
      if (response.status === 429) return unavailable("rate-limited");
      return unavailable("unavailable");
    }
    const length = response.headers.get("content-length");
    if (length && (!/^\d{1,8}$/.test(length) || Number(length) > 65_536)) {
      await response.body?.cancel().catch(() => undefined);
      return unavailable("unavailable");
    }
    const payload: unknown = await response.json();
    if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return unavailable("unavailable");
    const bars = (payload as Record<string, unknown>).bars;
    if (typeof bars !== "object" || bars === null || Array.isArray(bars)) return unavailable("unavailable");
    const bar = (bars as Record<string, unknown>).AAPL;
    if (typeof bar !== "object" || bar === null || Array.isArray(bar)) return unavailable("no-bar");
    const stamp = (bar as Record<string, unknown>).t;
    if (typeof stamp !== "string" || !Number.isFinite(Date.parse(stamp))) return unavailable("unavailable");
    const ageSeconds = Math.round((now.valueOf() - Date.parse(stamp)) / 1000);
    if (!Number.isFinite(ageSeconds) || ageSeconds < -30) return unavailable("unavailable");
    return { status: "available", latestBarAt: new Date(stamp).toISOString(), ageSeconds: Math.max(0, ageSeconds) };
  } catch {
    return unavailable("unavailable");
  }
}

async function probeCorporateActions(key: string, secret: string, fetcher: typeof fetch, now: Date, enabled: boolean): Promise<FeedProbe> {
  if (!enabled) return unavailable("not-configured");
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
  const startDate = new Date(date + "T00:00:00.000Z");
  startDate.setUTCDate(startDate.getUTCDate() - 30);
  const url = new URL("https://data.alpaca.markets/v1/corporate-actions");
  url.searchParams.set("symbols", "AAPL");
  url.searchParams.set("types", "forward_split,reverse_split");
  url.searchParams.set("region", "us");
  url.searchParams.set("start", startDate.toISOString().slice(0, 10));
  url.searchParams.set("end", date);
  url.searchParams.set("limit", "100");
  try {
    const response = await fetcher(url, {
      method: "GET",
      headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret, Accept: "application/json" },
      cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      if (response.status === 401) return unavailable("unauthorized");
      if (response.status === 403 || response.status === 422) return unavailable("not-entitled");
      if (response.status === 429) return unavailable("rate-limited");
      return unavailable("unavailable");
    }
    const length = response.headers.get("content-length");
    if (length && (!/^\d{1,8}$/.test(length) || Number(length) > 65_536)) {
      await response.body?.cancel().catch(() => undefined);
      return unavailable("unavailable");
    }
    const payload: unknown = await response.json();
    if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return unavailable("unavailable");
    const actions = (payload as Record<string, unknown>).corporate_actions;
    if (typeof actions !== "object" || actions === null || Array.isArray(actions)) return unavailable("unavailable");
    const groups = actions as Record<string, unknown>;
    if ((groups.forward_splits !== undefined && !Array.isArray(groups.forward_splits)) ||
        (groups.reverse_splits !== undefined && !Array.isArray(groups.reverse_splits))) return unavailable("unavailable");
    return { status: "available", latestBarAt: null, ageSeconds: null };
  } catch {
    return unavailable("unavailable");
  }
}

export async function getAlpacaFeedHealth(deps: Dependencies = {}): Promise<AlpacaFeedHealth> {
  const env = deps.env ?? process.env;
  const now = deps.clock?.() ?? new Date();
  const checkedAt = Number.isFinite(now.valueOf()) ? now.toISOString() : new Date(0).toISOString();
  const key = env.ALPACA_API_KEY;
  const secret = env.ALPACA_API_SECRET;
  if (!key || !secret) return { status: "not-configured", checkedAt, iex: unavailable("not-configured"), sip: unavailable("not-configured"), corporateActions: unavailable("not-configured") };
  const fetcher = deps.fetcher ?? fetch;
  const [iex, sip, corporateActions] = await Promise.all([
    probe("iex", key, secret, fetcher, now),
    probe("sip", key, secret, fetcher, now),
    probeCorporateActions(key, secret, fetcher, now, env.ALPACA_CORPORATE_ACTIONS_ENABLED === "true"),
  ]);
  return { status: "ready", checkedAt, iex, sip, corporateActions };
}

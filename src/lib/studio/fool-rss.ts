import { Parser } from "htmlparser2";

export type FoolHeadline = { headline: string; url: string; publishedAt: string; symbols: string[] };
export type FoolFeed = { status: "ok" | "unavailable"; retrievedAt: string | null; items: FoolHeadline[] };
const endpoint = "https://www.fool.com/a/feeds/foolwatch?apikey=foolwatch-feed";
const maxBytes = 2 * 1024 * 1024;
const refreshMs = 10 * 60_000;
const unavailable = (): FoolFeed => ({ status: "unavailable", retrievedAt: null, items: [] });

function articleUrl(value: string): string | null {
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || !["www.fool.com", "fool.com"].includes(u.hostname) ||
        u.username || u.password || u.port || !/^\/(?:investing|coverage|retirement)\//.test(u.pathname)) return null;
    // The original article is the same regardless of RSS attribution parameters.
    u.hash = "";
    return u.toString();
  } catch { return null; }
}

/** Read only the direct RSS item metadata. Never retain descriptions or article bodies. */
export function parseFoolFeed(xml: string, now = new Date()): FoolHeadline[] {
  if (!xml.trim() || !Number.isFinite(now.valueOf()) || /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml) ||
      !/<\/rss>\s*$/.test(xml) || /^\s*<\?xml[^?]*encoding\s*=\s*["'](?!utf-8["'])/i.test(xml)) throw new Error("Invalid RSS");
  const stack: string[] = [];
  const items: FoolHeadline[] = [];
  const seen = new Set<string>();
  let row: { title: string; link: string; pubDate: string; symbols: string[] } | null = null;
  let category = "";
  let categoryAllowed = false;
  let root = false;
  let channel = false;
  let count = 0;
  let invalid = false;
  const parser = new Parser({
    onopentag(name, attrs) {
      stack.push(name);
      if (stack.length === 1) { if (name !== "rss" || root) invalid = true; root = true; }
      if (stack.length === 2 && stack[0] === "rss" && name === "channel") channel = true;
      if (stack.length === 3 && stack[0] === "rss" && stack[1] === "channel" && name === "item") {
        count++;
        row = { title: "", link: "", pubDate: "", symbols: [] };
      }
      if (row && stack.length === 4 && name === "category") {
        category = "";
        categoryAllowed = /^https:\/\/www\.fool\.com\/stocks\/(NASDAQ|NYSE|AMEX|NYSEAMERICAN|OTC|NYSEARCA)$/i.test(attrs.domain ?? "");
      }
    },
    ontext(value) {
      if (!row || stack.length !== 4) return;
      const field = stack[3];
      if (field === "title" || field === "link" || field === "pubDate") row[field] = (row[field] + value).slice(0, 4096);
      if (field === "category" && categoryAllowed) category = (category + value).slice(0, 32);
    },
    onclosetag(name) {
      if (stack.pop() !== name) invalid = true;
      if (row && stack.length === 3 && name === "category" && categoryAllowed) {
        const ticker = category.trim().toUpperCase();
        if (/^[A-Z][A-Z0-9.-]{0,9}$/.test(ticker) && !row.symbols.includes(ticker) && row.symbols.length < 20) row.symbols.push(ticker);
        categoryAllowed = false;
      }
      if (row && stack.length === 2 && name === "item") {
        const url = articleUrl(row.link.trim());
        const ms = Date.parse(row.pubDate.trim());
        const headline = row.title.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim().slice(0, 240);
        const key = url ? new URL(url).pathname.replace(/\/$/, "") : "";
        if (url && headline && Number.isFinite(ms) && ms <= now.valueOf() && ms >= now.valueOf() - 72 * 3600_000 && !seen.has(key) && items.length < 50) {
          seen.add(key);
          items.push({ headline, url, publishedAt: new Date(ms).toISOString(), symbols: row.symbols });
        }
        row = null;
      }
    },
  }, { xmlMode: true, decodeEntities: true });
  parser.end(xml);
  if (invalid || !root || !channel || stack.length || (count > 0 && items.length === 0)) throw new Error("Invalid or unusable RSS entries");
  return items.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

async function boundedText(response: Response) {
  const size = Number(response.headers.get("content-length") ?? "0");
  if (size > maxBytes || !response.body) throw new Error("Invalid RSS size");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let sizeRead = 0;
  let xml = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      sizeRead += value.byteLength;
      if (sizeRead > maxBytes) { await reader.cancel(); throw new Error("Oversized RSS"); }
      xml += decoder.decode(value, { stream: true });
    }
    return xml + decoder.decode();
  } finally { reader.releaseLock(); }
}

/** Shared, bounded per-isolate cache. No cron, secrets, retries, or article persistence. */
type FeedFailure =
  | { reason: "upstream_http" | "redirect"; status: number }
  | { reason: "timeout" | "fetch_failed" | "invalid_body" | "invalid_feed" };

function reportFeedFailure(failure: FeedFailure) {
  // Fixed reasons and numeric status only. Do not log URLs, headers, error text or feed data.
  console.warn("radar.fool_rss.unavailable", failure);
}

export function createFoolReader(
  fetcher: typeof fetch = (...args) => fetch(...args),
  report: (failure: FeedFailure) => void = reportFeedFailure,
) {
  let cache: { at: number; data: FoolFeed } | undefined;
  let pending: Promise<FoolFeed> | undefined;
  return async (now = new Date()): Promise<FoolFeed> => {
    const at = now.valueOf();
    if (!Number.isFinite(at)) return unavailable();
    if (cache && at >= cache.at && at - cache.at < refreshMs) return cache.data;
    if (pending) return pending;
    pending = (async () => {
      let signal: AbortSignal | undefined;
      let stage: "fetch_failed" | "invalid_body" | "invalid_feed" = "fetch_failed";
      function fail(failure: FeedFailure) {
        try { report(failure); } catch { /* Observability must not break the response. */ }
        return unavailable();
      }
      try {
        signal = AbortSignal.timeout(8000);
        const response = await fetcher(endpoint, { headers: { Accept: "application/rss+xml, application/xml, text/xml" }, redirect: "manual", signal, cache: "no-store" });
        if (!response.ok) {
          const { status } = response;
          const redirect = response.type === "opaqueredirect" || (status >= 300 && status < 400);
          return fail({ reason: redirect ? "redirect" : "upstream_http", status });
        }
        stage = "invalid_body";
        const xml = await boundedText(response);
        stage = "invalid_feed";
        return { status: "ok", retrievedAt: now.toISOString(), items: parseFoolFeed(xml, now) } satisfies FoolFeed;
      } catch {
        return fail({ reason: signal?.aborted ? "timeout" : stage });
      }
    })().then(data => { cache = { at, data }; return data; }).finally(() => { pending = undefined; });
    return pending;
  };
}
export const readFoolFeed = createFoolReader();

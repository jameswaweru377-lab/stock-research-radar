import type { NewsEvidence, NewsItem } from "./types";
import {recordNewsUsage,type UsageDelta} from "./news-usage";

/**
 * Read-only Alpaca Market Data News REST adapter.
 * The provider's default end date honors the account's news entitlement and
 * may be delayed. Only one page is requested; no payment/plan changes,
 * upgrading, retry storms, streaming subscriptions, or full article bodies.
 * Documentation: https://docs.alpaca.markets/us/reference/news-3
 */
const source = "Alpaca News";
const endpoint = "https://data.alpaca.markets/v1beta1/news";
const lookbackMs = 72 * 60 * 60 * 1000;
const refreshMs = 60_000;
const maxResponseAgeMs = 5 * refreshMs;
const failureBackoffMs = 5 * refreshMs;
const maxSymbols = 15;
const maxArticles = 50;
const maxBytes = 1024 * 1024;
const maxCacheKeys = 8;
const tickerPattern = /^[A-Z][A-Z0-9.-]{0,9}$/;
type Credentials = { key: string; secret: string };
type Classification = Pick<NewsItem, "category" | "material">;

function symbolsForQuery(symbols: string[]): string[] | null {
  if (!Array.isArray(symbols) || !symbols.length || symbols.length > 64 ||
      symbols.some(symbol => typeof symbol !== "string" || !tickerPattern.test(symbol.trim().toUpperCase()))) return null;
  const result = [...new Set(symbols.map(symbol => symbol.trim().toUpperCase()))].sort();
  return result.length <= maxSymbols ? result : null;
}

function unavailable(reason: string, items: NewsItem[] = []): NewsEvidence {
  return { status: "unavailable", source, reason, retrievedAt: null, items };
}

/** Conservative, headline-only triage. A review flag is not a verified event,
 * bearish sentiment, a price prediction, or a buy/sell signal. */
export function classifyNews(headline: string): Classification {
  // A passing mention of an executive or regulator must not mask a different
  // material development. Prefer a positively matched review category.
  const candidates: Classification[] = [];
  if (/\b(?:ceo|cfo|coo|chief executive(?: officer)?|chief financial officer|chief operating officer|president|board chair(?:man|woman)?|chairman|chairwoman|director)\b/i.test(headline)) {
    const material = /\b(?:resign\w*|retir\w*|depart\w*|steps? down|stepping down|appoint\w*|names? (?:a |its )?new|oust\w*|terminat\w*|replac\w*|fired|dismiss\w*|succession|dies)\b/i.test(headline);
    candidates.push({ category: "leadership", material });
  }
  const clinical = /\b(?:clinical trial\w*|pivotal trial\w*|phase [1234iv]+(?:b)?(?: trial\w*)?|primary endpoint\w*|study results|trial results)\b/i.test(headline);
  const tradePolicy = /\b(?:export controls?|export restrictions?|trade restrictions?|trade sanctions?|export licen[cs]es?)\b/i.test(headline);
  const regulator = /\b(?:fda|sec|doj|ftc|ema|antitrust|regulator\w*|regulatory|recall\w*|investigation\w*|lawsuit\w*|fraud charges|data safety)\b/i.test(headline);
  if (clinical || regulator || tradePolicy) {
    const clinicalEvent = clinical && /\b(?:result\w*|met|meets?|miss\w*|fail\w*|success\w*|positive|negative|halt\w*|suspend\w*|terminated|stopped|endpoint\w* (?:achieved|missed)|safety concern\w*)\b/i.test(headline);
    const regulatoryEvent = regulator && /\b(?:approv\w*|reject\w*|deni(?:es|ed|al)|recall\w*|investigat\w*|probe\w*|lawsuit\w*|enforcement|sanction\w*|charges|sues?|settlement|halt\w*|warning letter|clear\w*)\b/i.test(headline);
    candidates.push({ category: "regulatory", material: clinicalEvent || regulatoryEvent || (tradePolicy && /\b(?:new|impos\w*|restrict\w*|ban\w*|tighten\w*|implement\w*|announc\w*|require\w*|faces?|lift\w*|chang\w*)\b/i.test(headline)) });
  }
  const preview = /\b(?:preview|ahead of|before|what to (?:watch|expect)|expected to report|estimates? (?:ahead|before)|analysts? predict)\b/i.test(headline);
  // "Not-for-profit" and "nonprofit" are about charities, not a company's profit.
  if (/\b(?:earnings|revenue|profits?|sales|guidance|quarterly|results|q[1-4]|full[- ]year outlook)\b/i.test(headline.replace(/\bnot[- ]for[- ]profit\b|\bnon[- ]?profit\b/gi, "charity"))) {
    const material = !preview && /\b(?:report\w*|post\w*|release\w*|result\w*|beat\w*|miss\w*|raise\w*|lowers?|cuts?|revis\w*|withdraw\w*|warn\w*|guidance (?:raised|lowered|cut|withdrawn)|loss\w* widened)\b/i.test(headline);
    candidates.push({ category: "earnings", material });
  }
  if (/\b(?:acqui(?:re\w*|sition\w*)|merger\w*|takeover\w*|bankruptcy|chapter 11|insolven\w*|share offering\w*|secondary offering\w*|share issuance|stock split|data breach|cyber[ -]?attack\w*|ransomware|hack(?:ed|ing)|security breach|restructur\w*)\b/i.test(headline)) {
    // Advice about attacks in general ("guidance on cyberattacks") is not an attack on the company.
    const advisory = /\b(?:guidance on|tips|how to|survey|study|protect\w* against|defend\w* against)\b/i.test(headline);
    const material = /\b(?:agrees? to|agreed to|to acquire|acquires?|announc\w*|complet\w*|files? for|filed for|bankruptcy|chapter 11|insolven\w*)\b/i.test(headline) ||
      (!advisory && /\b(?:data breach|cyber[ -]?attack\w*|ransomware|hack(?:ed|ing)|security breach)\b/i.test(headline));
    candidates.push({ category: "corporate", material });
  }
  if (/\b(?:fed(?:eral reserve)?|inflation|cpi|interest[- ]rates?|monetary policy|s&p 500|nasdaq|dow jones|jobs report|treasury yields?|stock market)\b/i.test(headline)) {
    candidates.push({ category: "market", material: false });
  }
  return candidates.find(candidate => candidate.material) ?? candidates[0] ?? { category: "other", material: false };
}

const issuerAliases: Record<string, RegExp> = {
  EXEL: /\bexelixis\b/i, EPAM: /\bepam\b/i, ANF: /\babercrombie\b/i, SN: /\bsharkninja\b/i,
  TGTX: /\btg therapeutics\b/i, VNT: /\bvontier\b/i, KNSA: /\bkiniksa\b/i, CGON: /\bcg oncology\b/i,
  CHKP: /\bcheck point\b/i, BBIO: /\bbridgebio\b/i, SNDK: /\bsandisk\b/i, NVDA: /\bnvidia\b/i,
  MRNA: /\bmoderna\b/i, AAPL: /\bapple\b/i, MSFT: /\bmicrosoft\b/i, AMD: /\b(?:advanced micro devices|amd)\b/i, COST: /\bcostco\b/i, WMT: /\bwalmart\b/i, JPM: /\b(?:jpmorgan|jp morgan|j\.p\. morgan)\b/i, XOM: /\b(?:exxon mobil|exxonmobil|exxon)\b/i, SPY: /\b(?:spdr|s&p 500)\b/i,
};
export type IssuerNames = Readonly<Record<string, string>>;
const corporateWords = /^(?:inc|incorporated|corp|corporation|co|company|companies|ltd|limited|plc|holdings?|group|sa|nv|ag|se|lp|llc|the|class|common|stock|shares?|ordinary|de|ads|adr|new)$/i;
const genericWords = /^(?:american|america|first|united|general|international|national|global|north|south|east|west|great|pacific|atlantic|central|southern|northern|western|eastern|energy|capital|financial|bank|royal|digital|advanced|applied|community|federal|home|life|health|data|power|real|us|usa|world|western|independence|innovative|premier|standard|universal|alpha|smart|next|bio|tech|technology|technologies|systems|solutions|industries|resources|therapeutics|pharmaceuticals)$/i;
/** A rule that finds a company by its own name in a headline: "Micron" for Micron Technology, "Advanced Micro" for
 * Advanced Micro Devices, "EQT" (exact case) for EQT Corp. Null when the name gives nothing distinctive. */
export function issuerNameRule(name: string): RegExp | null {
  const words = name.replace(/\/[A-Z]{2}\//g, " ").replace(/[^A-Za-z0-9&' -]/g, " ").split(/[\s-]+/).filter(word => word && !corporateWords.test(word));
  if (!words.length) return null;
  const esc = (word: string) => word.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");
  const [first, second] = words;
  if (first.length >= 4 && !genericWords.test(first)) return new RegExp(`\\b${esc(first)}\\b`, "i");
  if (second && (first + " " + second).length >= 7) return new RegExp(`\\b${esc(first)}[\\s-]+${esc(second)}\\b`, "i");
  // A short name in capitals (EQT, AT&T) must appear in capitals.
  return first.length >= 2 && first === first.toUpperCase() && /[A-Z]/.test(first) ? new RegExp(`(?:^|[^A-Za-z0-9])${esc(first)}(?![A-Za-z0-9])`) : null;
}
export function issuerCorroborated(symbol: string, text: string, name?: string): boolean {
  if (issuerAliases[symbol]?.test(text)) return true;
  if (name && issuerNameRule(name)?.test(text)) return true;
  const escaped = symbol.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");
  // Short tickers must appear as explicit exchange, cashtag or bracketed labels.
  return new RegExp(symbol.length < 4
    ? `(?:\\$|\\(|(?:NYSE|NASDAQ):\\s*)${escaped}(?![A-Z0-9])`
    : `(?:^|[^A-Za-z0-9])${escaped}(?![A-Za-z0-9])`).test(text);
}

function plainText(value: unknown, limit: number): string {
  if (typeof value !== "string") return "";
  // Never render provider markup or full article content. React also escapes all
  // returned strings when displayed, independently of this normalization.
  return value.slice(0, 4096)
    .replace(/&(?:amp|quot|apos|#39|lt|gt|nbsp);/gi, entity => {
      const replacements: Record<string, string> = { "&amp;": "&", "&quot;": '"', "&apos;": "'", "&#39;": "'", "&lt;": "<", "&gt;": ">", "&nbsp;": " " };
      return replacements[entity.toLowerCase()] ?? entity;
    })
    .replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)\s*>/gi, "")
    .replace(/<\/?[a-z][^>]*>/gi, " ")
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ").trim().slice(0, limit).trim();
}

function safeUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048 || /[\u0000-\u0020\u007f]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
        !url.hostname.includes(".") || /^[\d.]+$/.test(url.hostname) ||
        /(?:^|\.)(?:local|internal|localhost|test|invalid)$/i.test(url.hostname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function publicationDate(value: unknown): { stamp: string; ms: number } | null {
  if (typeof value !== "string") return null;
  const fields = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!fields) return null;
  const [, year, month, day, hour, minute, second] = fields;
  const calendarDay = new Date(year + "-" + month + "-" + day + "T00:00:00Z");
  const ms = Date.parse(value);
  if (!Number.isFinite(ms) || !Number.isFinite(calendarDay.valueOf()) || calendarDay.toISOString().slice(0, 10) !== year + "-" + month + "-" + day ||
      Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) return null;
  return { stamp: value, ms };
}

/** Validate an untrusted provider envelope, preserve publisher and exact event
 * timestamp, bound rows and text, and avoid a false "no events" on bad data. */
export function normalizeNews(payload: unknown, symbols: string[], now = new Date(), names: IssuerNames = {}): NewsEvidence {
  const requested = symbolsForQuery(symbols);
  const currentMs = now.valueOf();
  if (!requested || !Number.isFinite(currentMs)) return unavailable("Invalid bounded news request.");
  if (!isRecord(payload) || !Array.isArray(payload.news)) return unavailable("Alpaca returned an invalid news response.");

  const allowed = new Set(requested);
  const seenIds = new Map<string, NewsItem>();
  const seenLinks = new Map<string, NewsItem>();
  let invalid = 0;
  let outside = 0;
  let uncorroborated = 0;
  const lowerBound = currentMs - lookbackMs;
  const rows = payload.news.slice(0, maxArticles);
  for (const item of rows) {
    if (!isRecord(item) || !Array.isArray(item.symbols)) {
      invalid++;
      continue;
    }
    const tagged = [...new Set(item.symbols.slice(0, 256)
      .filter((symbol): symbol is string => typeof symbol === "string")
      .map(symbol => symbol.trim().toUpperCase())
      .filter(symbol => allowed.has(symbol)))].sort();
    if (!tagged.length) continue;

    const published = publicationDate(item.created_at);
    const identifier = typeof item.id === "number" && Number.isSafeInteger(item.id) && item.id > 0 ? String(item.id) :
      typeof item.id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(item.id) ? item.id : null;
    const headline = plainText(item.headline, 240);
    if (!identifier || !headline || !published || published.ms > currentMs) {
      invalid++;
      continue;
    }
    if (published.ms < lowerBound) {
      outside++;
      continue;
    }

    const summary = plainText(item.summary, 220);
    const classification = classifyNews(headline);
    const unconfirmedSymbols = tagged.filter(symbol => !issuerCorroborated(symbol, headline + " " + summary, names[symbol]));
    if (unconfirmedSymbols.length) uncorroborated++;
    // Do not present unrelated/unidentifiable non-material tags as company news.
    // Potential material tags are kept for cautious review, explicitly unconfirmed.
    const relevant = classification.material ? tagged : tagged.filter(symbol => !unconfirmedSymbols.includes(symbol));
    if (!relevant.length) continue;
    const url = safeUrl(item.url);
    const duplicate = seenIds.get(identifier) ?? (url ? seenLinks.get(url) : undefined);
    if (duplicate) {
      duplicate.symbols = [...new Set([...duplicate.symbols, ...relevant])].sort();
      duplicate.unconfirmedSymbols = duplicate.symbols.filter(symbol => !issuerCorroborated(symbol, duplicate.headline + " " + duplicate.summary));
      continue;
    }
    const row: NewsItem = {
      id: identifier, headline, summary,
      publishedAt: published.stamp, source: plainText(item.source, 80) || source,
      url, symbols: relevant, unconfirmedSymbols: relevant.filter(symbol => unconfirmedSymbols.includes(symbol)), ...classification,
    };
    seenIds.set(identifier, row);
    if (url) seenLinks.set(url, row);
  }

  const items = [...seenIds.values()].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  if (!items.length && (invalid || outside)) {
    return unavailable(outside ? "News entries are older than or outside the current 72-hour review window." :
      "Provider news entries could not be validated.");
  }
  const limited = payload.news.length > maxArticles || typeof payload.next_page_token === "string" && payload.next_page_token.length > 0;
  const notes: string[] = ["Up to 50 articles in one 72-hour query. Provider delay is unknown; coverage may be incomplete."];
  if (!items.length) notes.push("No matching news was returned for this limited 72-hour query. This does not establish that no events occurred.");
  if (uncorroborated) notes.push(`${uncorroborated} provider-tagged entries had issuer associations that could not be corroborated from the headline or summary; unrelated non-material tags were excluded and possible material events remain flagged for review.`);
  if (limited) notes.push("Limited to one page; additional articles may exist.");
  if (invalid) {
    notes.push("Some matching provider entries could not be validated, so coverage is incomplete.");
    return { status: "unavailable", source, items, retrievedAt: now.toISOString(), reason: notes.join(" ") };
  }
  if (outside) notes.push("Older articles outside the review window were excluded.");
  return { status: "ok", source, retrievedAt: now.toISOString(), reason: notes.join(" "), items };
}

function environmentCredentials(): Credentials | null {
  const key = process.env.ALPACA_API_KEY;
  const secret = process.env.ALPACA_API_SECRET;
  return key && secret ? { key, secret } : null;
}

/** Bound the response before JSON decoding; a 50-item response should be far
 * smaller than this ceiling without full article content. */
async function readPayload(response: Response): Promise<unknown> {
  const size = response.headers.get("content-length");
  if (size !== null && Number(size) > maxBytes) throw new Error("Oversized news response");
  if (!response.body) throw new Error("Missing news response body");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = "";
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      received += result.value.byteLength;
      if (received > maxBytes) {
        await reader.cancel();
        throw new Error("Oversized news response");
      }
      text += decoder.decode(result.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally {
    reader.releaseLock();
  }
}

function statusReason(status: number): string {
  if (status === 401 || status === 403) return "Existing Alpaca credentials or news access entitlement were rejected. Paid access is not enabled.";
  if (status === 429) return "Alpaca news rate limit reached. News evidence is unavailable until a later refresh.";
  return "Alpaca news request failed (provider status " + status + ").";
}

type NewsCacheEntry = { checkedAt: number; result: NewsEvidence };

/** Injection-friendly provider with a bounded in-process cache and coalesced
 * requests. The fixed-universe normalized results are independently cached by
 * the server framework. Do not persist minute-keyed raw payloads. */
export function createNewsProvider(
  fetcher: typeof fetch = (...args) => fetch(...args),
  readCredentials: () => Credentials | null = environmentCredentials,
) {
  const cache = new Map<string, NewsCacheEntry>();
  const pending = new Map<string, Promise<NewsEvidence>>();

  async function request(symbols: string[], credentials: Credentials, now: Date, names: IssuerNames = {}): Promise<NewsEvidence> {
    // Round the start conservatively. Exact article age is validated against
    // the caller's actual clock; the normalized evidence has a fixed cache key.
    const bucket = Math.floor(now.valueOf() / refreshMs) * refreshMs;
    const url = new URL(endpoint);
    url.searchParams.set("symbols", symbols.join(","));
    url.searchParams.set("start", new Date(bucket - lookbackMs).toISOString());
    // Omitting end lets Alpaca apply our existing account's permitted delay.
    url.searchParams.set("limit", String(maxArticles));
    url.searchParams.set("sort", "desc");
    url.searchParams.set("include_content", "false");
    const usage:UsageDelta={requests:1,errors:1};
    try {
      const response = await fetcher(url, {
        headers: { "APCA-API-KEY-ID": credentials.key, "APCA-API-SECRET-KEY": credentials.secret, Accept: "application/json" },
        redirect: "manual", signal: AbortSignal.timeout(8_000),
        cache: "no-store",
      });
      if (!response.ok) {if(response.status===429)usage.rateLimited=1;return unavailable(statusReason(response.status));}
      // A cached response's Date is a more conservative retrieval timestamp
      // than the current clock. Without Date, use the lower time-bucket bound.
      const responseTime = Date.parse(response.headers.get("date") ?? "");
      if (Number.isFinite(responseTime) && responseTime < now.valueOf() - maxResponseAgeMs) {
        await response.body?.cancel();
        return unavailable("Provider response is stale; older news is not reused as current evidence.");
      }
      if (Number.isFinite(responseTime) && responseTime > now.valueOf() + 60_000) {
        await response.body?.cancel();
        return unavailable("Provider response timestamp is invalid.");
      }
      const payload=await readPayload(response);
      const result = normalizeNews(payload, symbols, now, names);
      if(isRecord(payload)&&Array.isArray(payload.news)){usage.examined=Math.min(maxArticles,payload.news.length);usage.retained=result.items.length;}
      if(result.status==="ok")usage.errors=0;
      if (result.retrievedAt) result.retrievedAt = new Date(Number.isFinite(responseTime) ? Math.min(responseTime, now.valueOf()) : bucket).toISOString();
      return result;
    } catch {
      // Never return network exceptions, endpoint responses, or secrets.
      return unavailable("Alpaca news could not be retrieved or validated.");
    }finally{recordNewsUsage("alpaca",usage);}
  }

  return async function get(symbols: string[], now = new Date(), names: IssuerNames = {}): Promise<NewsEvidence> {
    const requested = symbolsForQuery(symbols);
    const checkedAt = now.valueOf();
    if (!requested || !Number.isFinite(checkedAt)) return unavailable("Provide a bounded news query of 1 to 15 valid symbols.");
    const credentials = readCredentials();
    if (!credentials) return unavailable("News data is not configured on the server.");
    const key = requested.join(",") + (requested.some(symbol => names[symbol]) ? "|" + requested.map(symbol => names[symbol] ?? "").join("|") : "");
    const previous = cache.get(key);
    if (previous && checkedAt >= previous.checkedAt && checkedAt - previous.checkedAt < (previous.result.status === "ok" ? refreshMs : failureBackoffMs)) {recordNewsUsage("alpaca",{cacheHits:1});return previous.result;}
    if (pending.has(key)) {recordNewsUsage("alpaca",{cacheHits:1});return pending.get(key)!;}
    if (pending.size >= maxCacheKeys) return unavailable("News refresh is busy; try again later.");
    const promise = request(requested, credentials, new Date(checkedAt), names).then(result => {
      // Expired successes are replaced by the new result, including errors.
      cache.delete(key);
      cache.set(key, { checkedAt, result });
      while (cache.size > maxCacheKeys) cache.delete(cache.keys().next().value!);
      return result;
    }).finally(() => pending.delete(key));
    pending.set(key, promise);
    return promise;
  };
}

const getNews = createNewsProvider();

/** Only use on the server. The browser must never receive these credentials. */
/** names (optional): company names by ticker, so a headline that names the company counts as about it. */
export function getNewsEvidence(symbols: string[], now = new Date(), names: IssuerNames = {}): Promise<NewsEvidence> {
  return getNews(symbols, now, names);
}

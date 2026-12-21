/** Server-side provider and daily cache. Never import from browser components. */
import "server-only";
import {researchSymbols} from "../data/seed";
import {reserveFreeProvider} from "../studio/free-provider-quota";
import { unstable_cache } from "next/cache";
import {
  MAX_CALENDAR_BYTES, calendarWindow, normalizeEarningsCalendar, type EarningsRow, restrictCalendarToResearchList, unavailableCalendar, type EarningsCalendar,
} from "./earnings";
type Env = Record<string, string | undefined>;
type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;
const DISABLED_REASON = "The optional provider is disabled or has no authorized server-side API key. No external calendar request was made.";
const FETCH_REASON = "The provider calendar is temporarily unavailable, over quota, or failed validation. No report dates were inferred.";

function providerKey(env: Env): string | null {
  const key = env.ALPHA_VANTAGE_API_KEY;
  return env.RADAR_EARNINGS_CALENDAR_ENABLED === "true" && !!key && /^[A-Za-z0-9_-]{8,128}$/.test(key) ? key : null;
}

async function boundedCsv(response: Response): Promise<string> {
  const length = response.headers.get("content-length");
  const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (!response.ok || !response.body || (length && (!/^\d+$/.test(length) || Number(length) > MAX_CALENDAR_BYTES)) ||
      !type || !["text/csv", "application/csv", "text/plain", "application/octet-stream", "application/x-download", "application/vnd.ms-excel"].includes(type)) {
    await response.body?.cancel();
    throw Error("Unexpected provider response.");
  }
  const reader = response.body.getReader(), decoder = new TextDecoder("utf-8", { fatal: true });
  const chunks: string[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_CALENDAR_BYTES) throw Error("Calendar too large.");
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    return chunks.join("");
  } catch {
    await reader.cancel().catch(() => {});
    throw Error("Unrecognized provider response.");
  } finally { reader.releaseLock(); }
}

/** Only called when enabled and authorized. No retries, secrets in cache keys,
 * caller-selected URLs, or requests made from the browser. */
export async function fetchEarningsCalendar(env: Env = process.env, fetcher: Fetcher = fetch, now?: Date, additionalSymbols:readonly string[]=[]): Promise<EarningsCalendar> {
  const key = providerKey(env);
  if (!key) return unavailableCalendar(DISABLED_REASON);
  try {
    const url = new URL("https://www.alphavantage.co/query");
    url.searchParams.set("function", "EARNINGS_CALENDAR");
    url.searchParams.set("horizon", "3month");
    url.searchParams.set("apikey", key);
    const response = await fetcher(url.toString(), {
      headers: { Accept: "text/csv" }, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(8_000),
    });
    const csv = await boundedCsv(response);
    if (csv.includes(key)) throw Error("Unexpected provider response.");
    return restrictCalendarToResearchList(normalizeEarningsCalendar(csv, (now ?? new Date()).toISOString()),additionalSymbols);
  } catch {
    // Transport exceptions may contain a URL with the API key. Never log or expose them.
    return unavailableCalendar(FETCH_REASON);
  }
}

const FINNHUB_REASON = "The calendar could not be loaded from Finnhub today (switched off, over quota or failed validation). No report dates were inferred.";
export const finnhubCalendarKey = (env: Env): string | null => {
  const key = env.FINNHUB_API_KEY;
  return env.RADAR_PRIVATE_SITE_ENABLED === "true" && env.RADAR_FINNHUB_ENABLED === "true" && !!key && /^[A-Za-z0-9_-]{8,128}$/.test(key) ? key : null;
};
/** A company whose own sales estimate is $3B or more for the quarter counts as big enough to follow. */
const bigSales = (value: unknown) => typeof value === "number" && value >= 3e9;
const hours: Record<string, string> = { bmo: "before the open", amc: "after the close", dmh: "during trading" };
/** Finnhub calendar: bounded date slices with one shared permit per actual request. */
export async function fetchFinnhubEarnings(env: Env, fetcher: Fetcher, now: Date, wanted: ReadonlySet<string>, reserve: () => Promise<boolean> = () => reserveFreeProvider("finnhub")): Promise<EarningsCalendar> {
  const key = finnhubCalendarKey(env);
  if (!key) return unavailableCalendar(DISABLED_REASON);
  try {
    const window = calendarWindow(now), day = 86_400_000, start = Date.parse(window.start + "T00:00:00Z"), end = Date.parse(window.end + "T00:00:00Z");
    // Start with one week per request; if a result reaches the provider row cap,
    // split that range instead of presenting truncated dates as complete.
    const slices: [string, string][] = [];
    const dayString=(ms:number)=>new Date(ms).toISOString().slice(0,10);
    for (let from = start; from <= end; from += 7 * day) slices.push([dayString(from), dayString(Math.min(end, from + 6 * day))]);
    const all: unknown[] = []; let failed = 0, succeeded = 0, attempted = 0, quotaBlocked = false;
    const queue = [...slices], deadline=Date.now()+10_000;
    const transient: [string,string][]=[];
    let recoveryAttempted=false;
    while(attempted<18 && !quotaBlocked && Date.now()<deadline){
      if(!queue.length){
        // Recover one isolated transient failure only, within the existing request/deadline budget.
        // Do not repeat a whole calendar fetch or retry quota, authorization or validation failures.
        if(recoveryAttempted||!succeeded||failed!==1||transient.length!==1)break;
        recoveryAttempted=true;failed--;queue.push(transient[0]);
      }
      const batch=queue.splice(0,Math.min(3,18-attempted));
      attempted+=batch.length;
      await Promise.all(batch.map(async ([from,to])=>{
        try {
          // Do not issue a provider request on a refused or failed permit.
          if(!await reserve().catch(()=>false)){quotaBlocked=true;failed++;return;}
          const remaining=deadline-Date.now();
          if(remaining<=0){failed++;return;}
          const url = new URL("https://finnhub.io/api/v1/calendar/earnings");
          url.searchParams.set("from", from); url.searchParams.set("to", to); url.searchParams.set("international", "false");
          let response:Response;
          try{
            response=await fetcher(url.toString(), { headers: { Accept: "application/json", "X-Finnhub-Token": key }, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(Math.min(8_000,remaining)) });
          }catch{if(!recoveryAttempted)transient.push([from,to]);failed++;return;}
          if(response.status===429){quotaBlocked=true;failed++;await response.body?.cancel().catch(()=>{});return;}
          if (!response.ok){if(response.status>=500&&!recoveryAttempted)transient.push([from,to]);await response.body?.cancel().catch(()=>{});failed++;return;}
          const raw = await response.json() as { earningsCalendar?: unknown };
          if (!Array.isArray(raw.earningsCalendar) || raw.earningsCalendar.length > 5_000) throw Error("shape");
          if(raw.earningsCalendar.length>=1500){
            const a=Date.parse(from+"T00:00:00Z"),b=Date.parse(to+"T00:00:00Z");
            if(a<b){const middle=a+Math.floor((b-a)/day/2)*day;queue.push([from,dayString(middle)],[dayString(middle+day),to]);return;}
            // Keep the known rows but report that even a single day was truncated.
            failed++;
          }
          all.push(...raw.earningsCalendar);succeeded++;
        }catch{failed++;}
      }));
    }
    failed+=queue.length;
    if(!succeeded)return unavailableCalendar(quotaBlocked?"The shared Finnhub request limit is currently unavailable. Company dates will be checked again after the cooldown.":FINNHUB_REASON);
    const raw = { earningsCalendar: all };
    const seen = new Set<string>(), rows: EarningsRow[] = [];
    for (const r of raw.earningsCalendar as Record<string, unknown>[]) {
      const symbol = r?.symbol, date = r?.date;
      if (typeof symbol !== "string" || !/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol) || typeof date !== "string" || !(wanted.has(symbol) || bigSales(r.revenueEstimate)) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < window.start || date > window.end || seen.has(symbol + date)) continue;
      seen.add(symbol + date);
      const quarter = Number.isInteger(r.quarter) && (r.quarter as number) >= 1 && (r.quarter as number) <= 4 ? (r.quarter as number) : undefined;
      rows.push({ symbol, name: symbol, reportDate: date, fiscalDateEnding: null, status: "expected", quarter, timing: typeof r.hour === "string" ? hours[r.hour] : undefined });
    }
    return { source: "Finnhub Earnings Calendar", sourceUrl: "https://finnhub.io/docs/api/earnings-calendar", sourceKind: "provider estimates", status: failed ? "partial" : "ok", reason: (failed ? failed + " date ranges could not be fully loaded, so some dates may be missing. " : "") + "Dates are provider estimates until the company confirms them. Covers our research list, strong companies, the daily discovery group and companies expecting $3B or more in quarterly sales.",
      retrievedAt: now.toISOString(), window, rows, coverage: { sourceRows: raw.earningsCalendar.length, validatedRows: rows.length, rejectedRows: 0, duplicateRows: 0, researchRows: rows.length } };
  } catch (error) { return unavailableCalendar(FINNHUB_REASON + (error instanceof Error && /^Finnhub /.test(error.message) ? " " + error.message : "")); }
}

export const CALENDAR_RETRY_MS=15*60_000;
export function createDailyCalendarService(load: (day: string) => Promise<EarningsCalendar>) {
  let warm: { day: string; retryAt:number; promise: Promise<EarningsCalendar> } | null = null;
  return (now = new Date()): Promise<EarningsCalendar> => {
    const day = now.toISOString().slice(0, 10);
    if (warm?.day === day && now.getTime() < warm.retryAt) return warm.promise;
    const entry={day,retryAt:Infinity,promise:Promise.resolve(unavailableCalendar(FETCH_REASON))};
    entry.promise=Promise.resolve().then(() => load(day)).catch(() => unavailableCalendar(FETCH_REASON)).then(result=>{
      if(result.status==="unavailable")entry.retryAt=now.getTime()+CALENDAR_RETRY_MS;
      return result;
    });
    warm=entry;
    return entry.promise;
  };
}

// Cache a successful normalized snapshot for the UTC day. A transient failure
// must not poison the distributed daily cache, nor trigger requests on every click.
class CalendarUnavailable extends Error {
  constructor(readonly calendar:EarningsCalendar){super("Calendar temporarily unavailable");}
}
const daily = createDailyCalendarService(async day => {
  const load = async () => {
    const {getDailyResearchPool}=await import("../studio/daily-research.server");
    const {readStrongSet}=await import("../market/listing-snapshot.server");
    const [pool,strong]=await Promise.all([getDailyResearchPool(),readStrongSet().catch(()=>[] as string[])]);
    const result=await fetchFinnhubEarnings(process.env,fetch,new Date(),new Set([...researchSymbols,...pool.candidates.map(c=>c.symbol),...strong]));
    if(result.status==="unavailable")throw new CalendarUnavailable(result);
    return result;
  };
  try{
    return await (process.env.NODE_ENV === "test" ? load() :
      unstable_cache(load, ["radar-earnings-calendar-v6", day], { revalidate: 86_400 })());
  }catch(error){return error instanceof CalendarUnavailable?error.calendar:unavailableCalendar(FETCH_REASON);}
});
export async function getEarningsCalendar(): Promise<EarningsCalendar> {
  if (!finnhubCalendarKey(process.env)) return unavailableCalendar(DISABLED_REASON);
  const now = new Date();
  const result = await daily(now);
  if (result.retrievedAt && result.retrievedAt.slice(0, 10) !== new Date().toISOString().slice(0, 10))
    return unavailableCalendar("The calendar snapshot is not from the current UTC day. No report dates were inferred.");
  return result;
}

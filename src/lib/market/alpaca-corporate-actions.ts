/** Bounded, opt-in personal research only. No broker/account or action-execution endpoints.
 * https://docs.alpaca.markets/us/reference/corporateactions-1
 * Query dates are provider process dates, not necessarily ex/effective dates.
 */
const SOURCE = "Alpaca corporate actions" as const;
const DAY = 86_400_000;
const LIMIT = 100;
const MAX_BYTES = 256_000;
const symbolPattern = /^[A-Z][A-Z0-9.-]{0,9}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Env = Record<string, string | undefined>;
type Window = { start: string; end: string };
type Group = { type: string; tickerFields: string[]; dateField?: "ex_date" | "effective_date" };
const groups: Record<string, Group> = {
  cash_dividends: { type: "cash dividend", tickerFields: ["symbol"], dateField: "ex_date" },
  stock_dividends: { type: "stock dividend", tickerFields: ["symbol"], dateField: "ex_date" },
  forward_splits: { type: "forward split", tickerFields: ["symbol"], dateField: "ex_date" },
  reverse_splits: { type: "reverse split", tickerFields: ["symbol", "new_symbol"], dateField: "ex_date" },
  spin_offs: { type: "spin-off", tickerFields: ["source_symbol", "new_symbol"], dateField: "ex_date" },
  cash_mergers: { type: "cash merger", tickerFields: ["acquiree_symbol", "acquirer_symbol"], dateField: "effective_date" },
  stock_mergers: { type: "stock merger", tickerFields: ["acquiree_symbol", "acquirer_symbol"], dateField: "effective_date" },
  stock_and_cash_mergers: { type: "stock and cash merger", tickerFields: ["acquiree_symbol", "acquirer_symbol"], dateField: "effective_date" },
  name_changes: { type: "name change", tickerFields: ["old_symbol", "new_symbol"] },
  unit_splits: { type: "unit split", tickerFields: ["old_symbol", "new_symbol", "alternate_symbol"], dateField: "effective_date" },
  redemptions: { type: "redemption", tickerFields: ["symbol"] },
  worthless_removals: { type: "worthless removal", tickerFields: ["symbol"] },
  rights_distributions: { type: "rights distribution", tickerFields: ["source_symbol", "new_symbol"], dateField: "ex_date" },
  partial_calls: { type: "partial call", tickerFields: ["symbol"] },
  reorganizations: { type: "reorganization", tickerFields: ["symbol"], dateField: "effective_date" },
  capital_gains_distributions: { type: "capital gains distribution", tickerFields: ["symbol"], dateField: "ex_date" },
};
export type AlpacaCorporateAction = {
  id: string;
  type: string;
  processDate: string;
  effectiveDate: string | null;
  effectiveDateKind: "ex-date" | "effective date" | null;
  payableDate: string | null;
  relatedSymbol: string | null;
  newRate: number | null;
  oldRate: number | null;
  cashRateUsd: number | null;
};
export type AlpacaCorporateActionResult = {
  diagnostic?: "disabled" | "denied" | "limited" | "incomplete" | "busy" | "unavailable";
  status: "ok" | "partial" | "empty" | "disabled" | "unavailable";
  symbol: string;
  source: typeof SOURCE;
  retrievedAt: string | null;
  start: string;
  end: string;
  reason: string;
  events: AlpacaCorporateAction[];
};
const record = (v: unknown): Record<string, unknown> | null => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const positive = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
function day(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + "T00:00:00Z");
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === v;
}
function result(symbol: string, window: Window, status: AlpacaCorporateActionResult["status"], reason: string, now?: Date, events: AlpacaCorporateAction[] = []): AlpacaCorporateActionResult {
  return { symbol, source: SOURCE, ...window, status, reason, retrievedAt: now && Number.isFinite(now.valueOf()) ? now.toISOString() : null, events };
}
function lookback(now: Date): Window {
  return Number.isFinite(now.valueOf()) ? { end: now.toISOString().slice(0, 10), start: new Date(now.valueOf() - 365 * DAY).toISOString().slice(0, 10) } : { start: "", end: "" };
}
export function corporateActionsEnabled(env: Env = process.env): boolean {
  return env.RADAR_PRIVATE_SITE_ENABLED === "true" && env.ALPACA_CORPORATE_ACTIONS_ENABLED === "true" &&
    Boolean(env.ALPACA_API_KEY?.trim() && env.ALPACA_API_SECRET?.trim());
}
export function normalizeAlpacaCorporateActions(raw: unknown, symbol: string, window: Window, now: Date): AlpacaCorporateActionResult {
  const bad = () => result(symbol, window, "unavailable", "The provider response could not be verified.", now);
  if (!symbolPattern.test(symbol) || !day(window.start) || !day(window.end) || window.start > window.end || window.end > lookback(now).end) return bad();
  const root = record(raw);
  const actions = record(root?.corporate_actions);
  if (!root || !actions || !Object.hasOwn(root, "next_page_token") ||
      (root.next_page_token !== null && typeof root.next_page_token !== "string")) return bad();
  let partial = Boolean(root.next_page_token);
  const events: AlpacaCorporateAction[] = [];
  const seen = new Map<string, string>();
  const conflicts = new Set<string>();
  let examined = 0;
  for (const [key, list] of Object.entries(actions)) {
    if (!Object.hasOwn(groups, key) || !Array.isArray(list)) { partial = true; continue; }
    const group = groups[key];
    if (examined + list.length > LIMIT) return bad();
    examined += list.length;
    for (const item of list) {
      const r = record(item);
      if (!r || typeof r.id !== "string" || !uuidPattern.test(r.id) || !day(r.process_date) ||
        r.process_date < window.start || r.process_date > window.end) { partial = true; continue; }
      const symbols = group.tickerFields.map(k => r[k]).filter((s): s is string => typeof s === "string" && symbolPattern.test(s));
      if (!symbols.includes(symbol)) { partial = true; continue; }
      const date = group.dateField ? r[group.dateField] : null;
      if ((group.dateField && !day(date)) || (r.payable_date !== undefined && r.payable_date !== null && r.payable_date !== "" && !day(r.payable_date))) { partial = true; continue; }
      const split = key === "forward_splits" || key === "reverse_splits";
      const validRatio = split && positive(r.new_rate) && positive(r.old_rate) && (key === "forward_splits" ? r.new_rate > r.old_rate : r.new_rate < r.old_rate);
      if (split && !validRatio) partial = true;
      const cash = key === "cash_dividends";
      if (cash && !positive(r.rate)) partial = true;
      const event: AlpacaCorporateAction = {
        id: r.id, type: group.type, processDate: r.process_date,
        effectiveDate: day(date) ? date : null,
        effectiveDateKind: group.dateField === "ex_date" ? "ex-date" : group.dateField === "effective_date" ? "effective date" : null,
        payableDate: day(r.payable_date) ? r.payable_date : null,
        relatedSymbol: symbols.find(s => s !== symbol) ?? null,
        newRate: validRatio ? r.new_rate as number : null, oldRate: validRatio ? r.old_rate as number : null,
        cashRateUsd: cash && r.currency === "USD" && positive(r.rate) ? r.rate : null,
      };
      const normalized=JSON.stringify(event);
      if(seen.has(event.id)){
        if(seen.get(event.id)!==normalized){partial=true;conflicts.add(event.id);}
        continue;
      }
      seen.set(event.id,normalized);
      events.push(event);
    }
  }
  const verifiedEvents=events.filter(e=>!conflicts.has(e.id));
  verifiedEvents.sort((a, b) => b.processDate.localeCompare(a.processDate) || a.id.localeCompare(b.id));
  return result(symbol, window, partial ? "partial" : verifiedEvents.length ? "ok" : "empty", partial
    ? "Some records were incomplete, unverified or beyond this single page. No further page was requested."
    : verifiedEvents.length ? "Provider-reported records only; verify status, terms and identity against issuer filings."
      : "No records returned in this process-date window. This is not evidence that no corporate actions occurred.", now, verifiedEvents);
}
async function boundedJson(response: Response): Promise<unknown> {
  if (!response.body || !response.headers.get("content-type")?.includes("application/json")) throw new Error("invalid");
  const reader = response.body.getReader();
  let size = 0;
  let text = "";
  const decoder = new TextDecoder();
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); throw new Error("too large"); }
      text += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally { reader.releaseLock(); }
}
export async function fetchAlpacaCorporateActions(symbol: string, now = new Date(), env: Env = process.env, fetcher: typeof fetch = fetch): Promise<AlpacaCorporateActionResult> {
  const window = lookback(now);
  if (!corporateActionsEnabled(env)) return result(symbol, window, "disabled", "Private, opt-in corporate-action data is not enabled.");
  if (!symbolPattern.test(symbol) || !window.start) return result(symbol, window, "unavailable", "Invalid symbol or process-date window.");
  try {
    const url = new URL("https://data.alpaca.markets/v1/corporate-actions");
    for (const [k, v] of Object.entries({ symbols: symbol, ...window, region: "us", limit: String(LIMIT), data_quality: "complete", sort: "desc" })) url.searchParams.set(k, v);
    const response = await fetcher(url, {
      method: "GET", cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(8000),
      headers: { "APCA-API-KEY-ID": env.ALPACA_API_KEY!, "APCA-API-SECRET-KEY": env.ALPACA_API_SECRET!, Accept: "application/json" },
    });
    if (!response.ok) return result(symbol, window, "unavailable", [401,403].includes(response.status)
      ? "Provider credentials or corporate-action entitlement could not be verified."
      : response.status === 429 ? "Provider rate limit reached. No retry was sent." : "Provider is temporarily unavailable.");
    // Preserve a real retrieval timestamp in production, and the injected
    // wall-clock in tests for deterministic fixture verification.
    return normalizeAlpacaCorporateActions(await boundedJson(response), symbol, window, fetcher === fetch ? new Date() : now);
  } catch { return result(symbol, window, "unavailable", "Corporate-action provider response could not be verified."); }
}

// Deliberately memory-only, bounded cache. No durable collection/public
// redistribution and no polling. Coalesce a same-symbol manual request.
const cache = new Map<string, { expires: number; value: AlpacaCorporateActionResult }>();
const pending = new Map<string, Promise<AlpacaCorporateActionResult>>();
let nextRequestAt = 0;
export async function getAlpacaCorporateActions(symbol: string): Promise<AlpacaCorporateActionResult> {
  const now = new Date(), window = lookback(now);
  if (!corporateActionsEnabled() || !symbolPattern.test(symbol)) return fetchAlpacaCorporateActions(symbol, now);
  const cached = cache.get(symbol);
  if (cached && cached.expires > now.valueOf() && cached.value.end === window.end) return cached.value;
  const request = pending.get(symbol);
  if (request) return request;
  if (valueBatch?.pending || pending.size >= 1 || now.valueOf() < nextRequestAt) return result(symbol, window, "unavailable", "Another lookup was just requested. No new provider request was sent.");
  nextRequestAt = now.valueOf() + 5_000;
  const retrieve = fetchAlpacaCorporateActions(symbol, now);
  pending.set(symbol, retrieve);
  try {
    const value = await retrieve;
    if (cache.size >= 30) cache.delete(cache.keys().next().value!);
    cache.set(symbol, { expires: Date.now() + (value.status === "unavailable" ? 5 : 60) * 60_000, value });
    if (value.status === "unavailable") nextRequestAt = Date.now() + 60_000;
    return value;
  } finally { pending.delete(symbol); }
}

// Share the existing provider cooldown and quota. One bounded request for every issuer
// in the selected Value cohorts, not one request per holding.
let valueBatch: {key:string;pending?:Promise<Record<string,AlpacaCorporateActionResult>>;until:number;rows:Record<string,AlpacaCorporateActionResult>}|undefined;
const valueBatchTypes="forward_split,reverse_split,stock_dividend,spin_off,cash_merger,stock_merger,stock_and_cash_merger,name_change,unit_split,reorganization,rights_distribution,redemption,worthless_removal";

export async function getValueCorporateActions(input:readonly string[],now=new Date(),env:Env=process.env,fetcher:typeof fetch=fetch):Promise<Record<string,AlpacaCorporateActionResult>>{
 const symbols=[...new Set(input)].sort();
 if(!symbols.length||symbols.length>12||symbols.some(s=>!symbolPattern.test(s)))return {};
 const window=lookback(now), key=window.end+":"+symbols.join(",");
 if(!window.end)return {};
 type Diagnostic=NonNullable<AlpacaCorporateActionResult["diagnostic"]>;
 const failed=(diagnostic:Diagnostic)=>{
  const status=diagnostic==="disabled"?"disabled":"unavailable";
  return Object.fromEntries(symbols.map(symbol=>[symbol,{...result(symbol,window,status,"The Value action history could not be verified.",now),diagnostic}]));
 };
 if(!corporateActionsEnabled(env))return failed("disabled");
 if(valueBatch?.key===key&&valueBatch.until>now.valueOf())return valueBatch.pending??valueBatch.rows;
 if(valueBatch?.pending||pending.size||now.valueOf()<nextRequestAt)return failed("busy");
 nextRequestAt=now.valueOf()+5_000;
 const requested=new Set(symbols);
 const lookup=(async()=>{
  try{
   const url=new URL("https://data.alpaca.markets/v1/corporate-actions");
   for(const [k,v] of Object.entries({symbols:symbols.join(","),types:valueBatchTypes,...window,region:"us",limit:String(LIMIT),data_quality:"all",sort:"desc"}))url.searchParams.set(k,v);
   const res=await fetcher(url,{method:"GET",cache:"no-store",redirect:"manual",signal:AbortSignal.timeout(3500),headers:{"APCA-API-KEY-ID":env.ALPACA_API_KEY!,"APCA-API-SECRET-KEY":env.ALPACA_API_SECRET!,Accept:"application/json"}});
   if(!res.ok){
    await res.body?.cancel().catch(()=>undefined);
    return failed(res.status===401||res.status===403?"denied":res.status===429?"limited":"unavailable");
   }
   const payload=record(await boundedJson(res)), actions=record(payload?.corporate_actions);
   if(!payload||payload.next_page_token!==null||!actions)return failed("incomplete");
   const perSymbol=new Map(symbols.map(symbol=>[symbol,{} as Record<string,unknown[]>]));
   let count=0;
   for(const [group,items] of Object.entries(actions)){
    if(!Object.hasOwn(groups,group)||!Array.isArray(items))return failed("incomplete");
    for(const item of items){
     const r=record(item);
     if(++count>LIMIT||!r)return failed("incomplete");
     const matched=new Set(groups[group].tickerFields.map(field=>r[field]).filter((s):s is string=>typeof s==="string"&&requested.has(s)));
     if(!matched.size)return failed("incomplete");
     for(const symbol of matched)(perSymbol.get(symbol)![group]??=[]).push(item);
    }
   }
   return Object.fromEntries(symbols.map(symbol=>[symbol,normalizeAlpacaCorporateActions({corporate_actions:perSymbol.get(symbol),next_page_token:null},symbol,window,now)]));
  }catch{return failed("unavailable");}
 })();
 valueBatch={key,pending:lookup,until:now.valueOf()+5_000,rows:{}};
 const rows=await lookup, success=Object.values(rows).some(r=>r.status==="ok"||r.status==="empty");
 valueBatch={key,rows,until:now.valueOf()+(success?60:5)*60_000};
 if(!success)nextRequestAt=Math.max(nextRequestAt,now.valueOf()+60_000);
 return rows;
}

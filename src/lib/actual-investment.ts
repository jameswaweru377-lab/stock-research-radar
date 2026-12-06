// Private server-side Google Sheets adapter. Never import from a client component.
import { fetchWithoutRedirect } from "./fetch-without-redirect";
const schemas = [
  ["portfolio_name","retrieved_at_utc","quote_as_of_utc","reporting_currency","portfolio_value","daily_change","daily_change_pct_points","holding_count","transaction_count","purchase_totals_usd","holding_gain_loss_sum_kes","source","status"],
  ["holding_key","ticker","company","exchange","share_price_usd","shares_displayed","day_change_kes","day_change_pct_points","gain_loss_kes","return_pct_points","market_value_kes","avg_purchase_price_usd","purchase_cost_usd","retrieved_at_utc"],
  ["transaction_key","transaction_date","ticker","company","exchange","action","price_usd","shares_displayed","total_usd","currency","first_seen_at_utc"],
  ["retrieved_at_utc","quote_as_of_utc","portfolio_value","currency","daily_change","daily_change_pct_points","holding_count","purchase_totals_usd","holding_gain_loss_sum_kes"],
] as const;
type Cell = string | number | null;
type Row = Record<string, Cell>;
export type ActualInvestment = { overview: Row; holdings: Row[]; transactions: Row[]; history: Row[] };
export type ActualInvestmentFailureStage = "not_configured" | "google_oauth" | "google_sheets" | "sheet_schema";
export class ActualInvestmentError extends Error {
  constructor(public readonly stage: ActualInvestmentFailureStage) {
    super("Private investment source is unavailable.");
    this.name = "ActualInvestmentError";
  }
}
export function actualInvestmentConfigStatus() {
  const {RADAR_INVESTMENT_ENABLED:enabled,RADAR_INVESTMENT_SHEET_ID:id,RADAR_GOOGLE_CLIENT_ID:clientId,RADAR_GOOGLE_CLIENT_SECRET:secret,RADAR_GOOGLE_REFRESH_TOKEN:refresh} = process.env;
  return {
    enabled: enabled === "true",
    sheetIdConfigured: !!id && /^[A-Za-z0-9_-]{20,100}$/.test(id),
    googleClientIdConfigured: !!clientId,
    googleClientSecretConfigured: !!secret,
    googleRefreshTokenConfigured: !!refresh,
  };
}
function rows(value: unknown, headers: readonly string[]): Row[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 1001 || !Array.isArray(value[0]) ||
      value[0].length !== headers.length || headers.some((h,i) => value[0][i] !== h)) throw new Error("Invalid sheet schema");
  return value.slice(1).filter(row => Array.isArray(row) && row.some(cell => cell !== "" && cell != null)).map(row => {
    if (!Array.isArray(row) || row.length > headers.length) throw new Error("Invalid sheet row");
    return Object.fromEntries(headers.map((h,i) => {
      const cell: unknown = row[i];
      if (cell == null || cell === "") return [h,null];
      if (typeof cell === "string" && cell.length <= 500 || typeof cell === "number" && Number.isFinite(cell)) return [h,cell];
      throw new Error("Invalid sheet cell");
    }));
  });
}
export function parseInvestment(value: unknown): ActualInvestment {
  if (!value || typeof value !== "object" || !("valueRanges" in value) || !Array.isArray(value.valueRanges) || value.valueRanges.length !== 4) throw new Error("Invalid source");
  const [overview,holdings,transactions,history] = schemas.map((schema,i) => rows((value.valueRanges as {values?:unknown}[])[i]?.values,schema));
  if (overview.length !== 1 || overview[0].holding_count === null || overview[0].transaction_count === null ||
      Number(overview[0].holding_count) !== holdings.length || Number(overview[0].transaction_count) !== transactions.length ||
      holdings.some(r => !r.holding_key || !r.ticker) || transactions.some(r => !r.transaction_key) ||
      new Set(holdings.map(r=>r.holding_key)).size !== holdings.length || new Set(transactions.map(r=>r.transaction_key)).size !== transactions.length) throw new Error("Incomplete source");
  return {overview:overview[0],holdings,transactions,history};
}
async function boundedJson(response: Response): Promise<unknown> {
  if (!response.ok || !response.body) throw new Error("Source unavailable");
  const reader = response.body.getReader(); const decoder = new TextDecoder(); let data = ""; let size = 0;
  try {
    while (true) { const part = await reader.read(); if (part.done) break; size += part.value.byteLength;
      if (size > 2_000_000) { await reader.cancel(); throw new Error("Source too large"); }
      data += decoder.decode(part.value,{stream:true});
    }
    return JSON.parse(data + decoder.decode());
  } finally { reader.releaseLock(); }
}
export async function readActualInvestment(): Promise<ActualInvestment> {
  const {RADAR_INVESTMENT_SHEET_ID:id,RADAR_GOOGLE_CLIENT_ID:clientId,RADAR_GOOGLE_CLIENT_SECRET:secret,RADAR_GOOGLE_REFRESH_TOKEN:refresh} = process.env;
  const config = actualInvestmentConfigStatus();
  if (!config.enabled || !config.sheetIdConfigured || !config.googleClientIdConfigured || !config.googleClientSecretConfigured || !config.googleRefreshTokenConfigured || !id || !clientId || !secret || !refresh) {
    throw new ActualInvestmentError("not_configured");
  }
  const opts = {cache:"no-store",signal:AbortSignal.timeout(9000)} as const;
  let tokenPayload: unknown;
  try {
    tokenPayload = await boundedJson(await fetchWithoutRedirect("https://oauth2.googleapis.com/token",{...opts,method:"POST",body:new URLSearchParams({client_id:clientId,client_secret:secret,refresh_token:refresh,grant_type:"refresh_token"})}));
  } catch {
    throw new ActualInvestmentError("google_oauth");
  }
  if (!tokenPayload || typeof tokenPayload !== "object" || !("access_token" in tokenPayload) || typeof tokenPayload.access_token !== "string") {
    throw new ActualInvestmentError("google_oauth");
  }
  const query = new URLSearchParams({valueRenderOption:"UNFORMATTED_VALUE",dateTimeRenderOption:"FORMATTED_STRING"});
  for (const range of ["'Portfolio Overview'!A1:M3","Holdings!A1:N1002","Transactions!A1:K1002","'Performance History'!A1:I1002"]) query.append("ranges",range);
  let sheetPayload: unknown;
  try {
    const response = await fetch("https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(id)+"/values:batchGet?"+query,{...opts,headers:{Authorization:"Bearer "+tokenPayload.access_token}});
    sheetPayload = await boundedJson(response);
  } catch {
    throw new ActualInvestmentError("google_sheets");
  }
  try {
    return parseInvestment(sheetPayload);
  } catch {
    throw new ActualInvestmentError("sheet_schema");
  }
}

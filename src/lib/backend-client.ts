/** Server-side optional health probe. Never forward caller input or credentials. */
const RAILWAY_ORIGIN = /^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.up\.railway\.app\/?$/;
const MAX_RESPONSE_BYTES = 4096;
const PROBE_TIMEOUT_MS = 4000;

export type BackendHealth = {
  status: "available" | "not_configured" | "unavailable";
  researchMode: "research-only";
  liveExecution: false;
  backtestEnabled: boolean;
  reason: string;
};

/** Accept only Railway-generated HTTPS origins configured in the server environment. */
export function resolveBackendHealthEndpoint(origin: string | undefined): URL | null {
  if (typeof origin !== "string" || origin.trim() !== origin || !RAILWAY_ORIGIN.test(origin)) return null;
  return new URL("/health", origin);
}

function result(status: BackendHealth["status"], reason: string, backtestEnabled = false): BackendHealth {
  return { status, researchMode: "research-only", liveExecution: false, backtestEnabled, reason };
}

async function readLimitedJson(response: Response): Promise<unknown> {
  const mediaType = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (mediaType !== "application/json" || !response.body) throw new Error("Unexpected response");
  const length = response.headers.get("content-length");
  if (length !== null && (!/^\d{1,10}$/.test(length) || Number(length) > MAX_RESPONSE_BYTES)) {
    void response.body.cancel().catch(() => undefined);
    throw new Error("Response too large");
  }
  const reader = response.body.getReader();
  try {
    const bytes = new Uint8Array(MAX_RESPONSE_BYTES);
    let total = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (total + chunk.value.byteLength > bytes.byteLength) throw new Error("Response too large");
      bytes.set(chunk.value, total);
      total += chunk.value.byteLength;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, total)));
  } finally {
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export async function getBackendHealth(
  origin: string | undefined = process.env.RADAR_BACKEND_ORIGIN,
  fetcher: typeof fetch = fetch,
): Promise<BackendHealth> {
  const endpoint = resolveBackendHealthEndpoint(origin);
  if (!endpoint) return result("not_configured", "Optional private research service has no valid configured Railway HTTPS origin.");
  try {
    const response = await fetcher(endpoint, {
      method: "GET",
      headers: { Accept: "application/json" },
      redirect: "manual",
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      return result("unavailable", "Research service did not return a healthy response.");
    }
    const report = await readLimitedJson(response);
    if (typeof report !== "object" || report === null || Array.isArray(report)) {
      return result("unavailable", "Research service returned invalid health data.");
    }
    const health = report as Record<string, unknown>;
    if (health.status !== "ok" || health.mode !== "research-only" || health.liveExecution !== false ||
        typeof health.backtestEnabled !== "boolean" || health.storage !== "none" || health.marketFeed !== "not connected") {
      return result("unavailable", "Research service did not confirm the expected research-only configuration.");
    }
    return result("available", health.backtestEnabled
      ? "Research service responds and reports backtesting enabled; authenticated evaluation remains separate."
      : "Research service responds; historical evaluation is not configured.", health.backtestEnabled);
  } catch {
    return result("unavailable", "Research service is unreachable or returned an invalid response.");
  }
}

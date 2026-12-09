/**
 * Explicitly opt-in local CLI. Never imported by a web route, client, or
 * production inference pipeline; no remote fallback or automatic model pull.
 * An installed offline Ollama model selects evidence references, not facts.
 */
import { open } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import type { AnalystBrief, AnalystItem, AnalystTopic } from "./analyst";

export type LocalAnalystEnv = Readonly<Record<string, string | undefined>>;
export type LocalAnalystResult =
  | { status: "disabled" | "unavailable"; reason: string }
  | { status: "draft"; label: "Local model draft focus"; model: string; focus: AnalystItem[] };

const endpoint = "http://127.0.0.1:11434/api/generate";
const localModels = new Set(["llama3.2:3b", "llama3.2:1b", "qwen2.5:3b", "qwen2.5:7b", "mistral:7b"]);
const allowedTopics = new Set<AnalystTopic>([
  "financial-coverage", "revenue", "earnings", "cash-flow", "leverage", "valuation", "financial-health", "price-coverage",
  "price-return", "relative-return", "volatility", "market-coverage", "market-regime", "news-coverage", "material-news",
  "business-risk", "research-validation",
]);
const groupKeys = [["facts", "fact"], ["strengths", "strength"], ["cautions", "caution"], ["questions", "question"]] as const;
const maxInputBytes = 64 * 1024;
const maxResponseBytes = 64 * 1024;
const maxItems = 64;
type Signal = { id: string; topic: AnalystTopic; kind: "fact" | "strength" | "caution" | "question"; value?: number };
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const unavailable = (): LocalAnalystResult => ({ status: "unavailable", reason: "Local model draft could not be validated. Use the deterministic analyst instead." });

function modelFor(env: LocalAnalystEnv): string | null {
  if (env.NODE_ENV !== "development" || env.VERCEL || env.VERCEL_ENV || env.RAILWAY_ENVIRONMENT || env.RAILWAY_PROJECT_ID ||
      env.NETLIFY || env.AWS_LAMBDA_FUNCTION_NAME || env.RADAR_LOCAL_ANALYST_ENABLED !== "true" ||
      env.RADAR_LOCAL_ANALYST_OFFLINE_CONFIRMED !== "true") return null;
  const model = env.RADAR_LOCAL_ANALYST_MODEL ?? "llama3.2:3b";
  return localModels.has(model) ? model : null;
}

function normalizeBrief(input: unknown): { signals: Signal[]; byId: Map<string, AnalystItem> } | null {
  if (!record(input) || input.mode !== "deterministic" || typeof input.symbol !== "string" || !/^[A-Z][A-Z0-9.-]{0,9}$/.test(input.symbol) ||
      typeof input.summary !== "string" || input.summary.length > 400) return null;
  const signals: Signal[] = [];
  const byId = new Map<string, AnalystItem>();
  for (const [key, kind] of groupKeys) {
    const group = input[key];
    if (!Array.isArray(group) || group.length > 24) return null;
    for (const item of group) {
      if (!record(item) || typeof item.topic !== "string" || !allowedTopics.has(item.topic as AnalystTopic) ||
          item.id !== kind + "-" + item.topic || byId.has(item.id) || typeof item.text !== "string" || !item.text || item.text.length > 700 ||
          typeof item.source !== "string" || !item.source || item.source.length > 500 ||
          (item.value !== undefined && (typeof item.value !== "number" || !Number.isFinite(item.value) || Math.abs(item.value) > 1e18))) return null;
      const typed = { id: item.id, topic: item.topic as AnalystTopic, text: item.text, source: item.source, ...(typeof item.value === "number" ? { value: item.value } : {}) };
      byId.set(item.id, typed);
      // Only enumerated topics, generated reference IDs, groups and public
      // numeric examples go to the local model. No company name, symbol,
      // free-form provider text, source URLs, user profile or credentials.
      signals.push({ id: typed.id, topic: typed.topic, kind, ...(typeof item.value === "number" ? { value: item.value } : {}) });
      if (signals.length > maxItems) return null;
    }
  }
  return signals.length ? { signals, byId } : null;
}

async function readBounded(response: Response): Promise<unknown> {
  if (!response.body || Number(response.headers.get("content-length")) > maxResponseBytes) throw new Error("Invalid local response");
  const reader = response.body.getReader();
  let size = 0;
  const decoder = new TextDecoder();
  let value = "";
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > maxResponseBytes) {
        await reader.cancel();
        throw new Error("Oversized local response");
      }
      value += decoder.decode(next.value, { stream: true });
    }
    return JSON.parse(value + decoder.decode());
  } finally {
    reader.releaseLock();
  }
}

/** Caller supplies the previously validated public deterministic brief. This
 * function never executes model instructions. Any output other than known IDs
 * fails closed, and a material-review caution cannot be omitted. */
export async function runLocalAnalyst(
  brief: AnalystBrief,
  env: LocalAnalystEnv = process.env,
  fetcher: typeof fetch = (...args) => fetch(...args),
): Promise<LocalAnalystResult> {
  const model = modelFor(env);
  if (!model) return { status: "disabled", reason: "Local inference is disabled. Explicit offline development CLI opt-in and an installed allowed model are required." };
  const normalized = normalizeBrief(brief);
  if (!normalized) return unavailable();
  try {
    const prompt = [
      "Select up to five IDs from the supplied evidence signals for a concise analyst research-focus draft. Do not infer new facts or give buy/sell/hold/trading advice.",
      "Include caution-material-news if present, at least one caution if available, and at least one open question if available. Return only a JSON object with a focusIds array of existing unique IDs, highest-priority first.",
      "Signals are categorized public evidence; numeric values are percentages for growth/returns/volatility/leverage, USD for cash flow, and a multiple for valuation. An absent value is not zero.",
      JSON.stringify(normalized.signals),
    ].join("\n");
    const response = await fetcher(endpoint, {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
      redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(30_000),
      body: JSON.stringify({
        model, stream: false, keep_alive: 0, prompt,
        format: { type: "object", properties: { focusIds: { type: "array", items: { type: "string", enum: normalized.signals.map(signal => signal.id) }, minItems: 1, maxItems: 5, uniqueItems: true } }, required: ["focusIds"], additionalProperties: false },
        options: { temperature: 0, num_predict: 160, num_ctx: 4096 },
      }),
    });
    if (!response.ok) return unavailable();
    const result = await readBounded(response);
    if (!record(result) || result.done !== true || typeof result.response !== "string" || result.response.length > 2500) return unavailable();
    const output: unknown = JSON.parse(result.response);
    if (!record(output) || Object.keys(output).length !== 1 || !Array.isArray(output.focusIds) ||
        output.focusIds.length < 1 || output.focusIds.length > 5 || new Set(output.focusIds).size !== output.focusIds.length ||
        output.focusIds.some(id => typeof id !== "string" || !normalized.byId.has(id))) return unavailable();
    const selected = output.focusIds as string[];
    if (normalized.byId.has("caution-material-news") && !selected.includes("caution-material-news")) return unavailable();
    if (normalized.signals.some(signal => signal.kind === "caution") && !selected.some(id => id.startsWith("caution-"))) return unavailable();
    if (normalized.signals.some(signal => signal.kind === "question") && !selected.some(id => id.startsWith("question-"))) return unavailable();
    return {
      status: "draft", label: "Local model draft focus", model, focus: selected.map(id => normalized.byId.get(id)!),
    };
  } catch {
    return unavailable();
  }
}

async function readLocalInput(path: string): Promise<AnalystBrief> {
  const file = await open(path, "r");
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > maxInputBytes) throw new Error("Invalid input");
    const data = Buffer.alloc(maxInputBytes + 1);
    let offset = 0;
    while (offset < data.length) {
      const read = await file.read(data, offset, data.length - offset, null);
      if (!read.bytesRead) break;
      offset += read.bytesRead;
    }
    if (offset > maxInputBytes) throw new Error("Invalid input");
    return JSON.parse(data.subarray(0, offset).toString("utf8")) as AnalystBrief;
  } finally {
    await file.close();
  }
}

// Only invoked as a local Node 24 CLI; importing in a test performs no I/O.
async function cli() {
  if (!modelFor(process.env)) {
    process.stderr.write("Offline local analyst is disabled. See the project setup instructions.\n");
    process.exitCode = 1;
    return;
  }
  if (process.argv.length !== 3) {
    process.stderr.write("Usage: node src/lib/studio/local-analyst.ts exported-analyst-brief.json\n");
    process.exitCode = 1;
    return;
  }
  try {
    const result = await runLocalAnalyst(await readLocalInput(process.argv[2]));
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
    if (result.status !== "draft") process.exitCode = 1;
  } catch {
    process.stderr.write("Invalid or unreadable analyst brief. Use an unmodified exported evidence file.\n");
    process.exitCode = 1;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void cli();

/** Reads research workflow runs and starts one. Server only: the token never reaches the browser. */
export const REPO = "jameswaweru377-lab/stock-research-radar";
const BUSY = new Set(["queued", "in_progress", "waiting", "pending", "requested"]);

export type RunInfo = { state: "running" | "success" | "failed" | "none"; lastSuccessAt: string | null; lastRunAt: string | null };

async function gh(path: string, token: string | undefined, init: RequestInit = {}, fetchImpl: typeof fetch = fetch) {
  return fetchImpl("https://api.github.com/repos/" + REPO + path, {
    ...init,
    headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "stock-research-radar", ...(token ? { Authorization: "Bearer " + token } : {}), ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(15000),
  });
}

/** Latest few runs of each workflow file, reduced to what the page shows. */
export async function workflowStates(files: string[], token?: string, fetchImpl: typeof fetch = fetch): Promise<Record<string, RunInfo>> {
  const entries = await Promise.all([...new Set(files)].map(async file => {
    const r = await gh("/actions/workflows/" + file + "/runs?per_page=5", token, {}, fetchImpl);
    if (!r.ok) throw new Error("GitHub " + r.status);
    const runs: { status: string; conclusion: string | null; updated_at: string }[] = (await r.json()).workflow_runs ?? [];
    const latest = runs[0];
    const ok = runs.find(x => x.conclusion === "success");
    const state: RunInfo["state"] = !latest ? "none" : BUSY.has(latest.status) ? "running" : latest.conclusion === "success" ? "success" : "failed";
    return [file, { state, lastSuccessAt: ok?.updated_at ?? null, lastRunAt: latest && !BUSY.has(latest.status) ? latest.updated_at : null }] as const;
  }));
  return Object.fromEntries(entries);
}

export async function dispatch(file: string, token: string, fetchImpl: typeof fetch = fetch) {
  const r = await gh("/actions/workflows/" + file + "/dispatches", token, { method: "POST", body: JSON.stringify({ ref: "main" }), headers: { "Content-Type": "application/json" } }, fetchImpl);
  if (r.status !== 204) throw new Error("GitHub " + r.status);
}

import { dispatch, workflowStates } from "../../../../lib/research-runs-github";
import { manualBlock, runSpecs } from "../../../../lib/research-runs";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });
const files = [...new Set(Object.values(runSpecs).map(s => s.workflow).filter((w): w is string => !!w))];
let cache: { at: number; value: Awaited<ReturnType<typeof workflowStates>> } | null = null;

async function states(fresh: boolean) {
  if (!fresh && cache && Date.now() - cache.at < 60_000) return cache.value;
  cache = { at: Date.now(), value: await workflowStates(files, process.env.RESEARCH_DISPATCH_TOKEN) };
  return cache.value;
}

/** Signed-in owner only: the private-site proxy covers every /api path. */
export async function GET() {
  try {
    return reply({ runs: await states(false), canRun: !!process.env.RESEARCH_DISPATCH_TOKEN });
  } catch { return reply({ error: "Run status is unavailable right now." }, 502); }
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return reply({ error: "Not allowed." }, 403);
  const body = await request.json().catch(() => null) as { name?: unknown } | null;
  const name = typeof body?.name === "string" ? body.name : "";
  const spec = Object.hasOwn(runSpecs, name) ? runSpecs[name] : undefined;
  if (!spec) return reply({ error: "Unknown test." }, 400);
  const token = process.env.RESEARCH_DISPATCH_TOKEN;
  if (!token) return reply({ error: "Manual runs are not set up yet (RESEARCH_DISPATCH_TOKEN is missing)." }, 503);
  try {
    const all = await states(true);
    const running = Object.entries(runSpecs).find(([, s]) => s.workflow && all[s.workflow]?.state === "running");
    if (running) return reply({ error: "Another test is running now: " + running[0] + ". Try again when it finishes." }, 409);
    const last = spec.workflow ? all[spec.workflow]?.lastSuccessAt : null;
    const block = manualBlock(spec, last ? new Date(last) : null, new Date());
    if (block) return reply({ error: block }, 403);
    await dispatch(spec.workflow!, token);
    cache = null;
    return reply({ ok: true });
  } catch { return reply({ error: "Could not start the run. Try again in a minute." }, 502); }
}

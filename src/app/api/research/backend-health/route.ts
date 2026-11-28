import { getBackendHealth } from "@/lib/backend-client";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Explicit, bounded probe only. No automatic polling or data uploads. */
export async function GET() {
  const result = await getBackendHealth();
  return Response.json(result, {
    status: result.status === "unavailable" ? 503 : 200,
    headers: { "Cache-Control": "no-store, max-age=0", "X-Content-Type-Options": "nosniff" },
  });
}

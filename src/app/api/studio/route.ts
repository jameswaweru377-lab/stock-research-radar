import { getStudioSnapshot } from "@/lib/studio/snapshot";
import { archiveBucket, saveScoreDay } from "@/lib/studio/score-archive-r2";
import { getCloudflareContext } from "@opennextjs/cloudflare";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 240;
export async function GET() {
  try {
    const snapshot = await getStudioSnapshot();
    const bucket = archiveBucket();
    // Save the day's scores after replying; a failed save must never break the page.
    if (bucket) try { getCloudflareContext().ctx.waitUntil(saveScoreDay(bucket, snapshot).catch(() => null)); } catch { /* not on Cloudflare */ }
    return Response.json(snapshot, {headers:{"Cache-Control":"no-store"}});
  } catch {
    return Response.json({status:"unavailable",reason:"Research evidence is temporarily unavailable.",liveExecution:false},{status:503,headers:{"Cache-Control":"no-store"}});
  }
}

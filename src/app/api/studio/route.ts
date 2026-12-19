import { timingSafeEqual } from "node:crypto";
import { getSavedStudioSnapshot, refreshStudioSnapshot } from "@/lib/studio/snapshot";
import { archiveBucket, saveScoreDay } from "@/lib/studio/score-archive-r2";
import { getCloudflareContext } from "@opennextjs/cloudflare";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 240;
/** Only the 15-minute cron (report token) may force a rebuild; everyone else reads the saved copy. */
function isCron(request: Request) {
  let fromWorker: string | undefined;
  try { fromWorker = (getCloudflareContext().env as unknown as Record<string, string | undefined>).RADAR_STUDIO_REPORT_TOKEN; } catch { /* not on Cloudflare */ }
  const want = fromWorker ?? process.env.RADAR_STUDIO_REPORT_TOKEN ?? "", got = (request.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  return /^[a-f0-9]{64}$/.test(want) && got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}
export async function GET(request: Request) {
  try {
    const bucket = archiveBucket();
    const asked = new URL(request.url).searchParams.get("refresh") === "1", refresh = asked && isCron(request);
    // Fail closed: the private gate lets a ?refresh=1 call with a token through to here, so a wrong token gets nothing.
    if (asked && !refresh) { console.info("Studio refresh refused: report token did not match"); return Response.json({error:"Not authorized."},{status:401,headers:{"Cache-Control":"no-store"}}); }
    const started = Date.now();
    const snapshot = refresh ? await refreshStudioSnapshot(bucket) : await getSavedStudioSnapshot(bucket);
    if (refresh) console.info("Studio refresh built", snapshot.generatedAt, Date.now() - started, "ms", bucket ? "saved" : "no bucket");
    // Save the day's scores; a failed save must never break the page.
    if (bucket) {
      const save = saveScoreDay(bucket, snapshot).catch(() => null);
      if (refresh) await save; else try { getCloudflareContext().ctx.waitUntil(save); } catch { /* not on Cloudflare */ }
    }
    return Response.json(snapshot, {headers:{"Cache-Control":"no-store"}});
  } catch (error) {
    console.info("Studio snapshot failed", error instanceof Error ? error.message : String(error));
    return Response.json({status:"unavailable",reason:"Research evidence is temporarily unavailable.",liveExecution:false},{status:503,headers:{"Cache-Control":"no-store"}});
  }
}

import { getStudioSnapshot } from "@/lib/studio/snapshot";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 240;
export async function GET() {
  try {
    return Response.json(await getStudioSnapshot(), {headers:{"Cache-Control":"no-store"}});
  } catch {
    return Response.json({status:"unavailable",reason:"Research evidence is temporarily unavailable.",liveExecution:false},{status:503,headers:{"Cache-Control":"no-store"}});
  }
}

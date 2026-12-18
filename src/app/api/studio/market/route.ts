import { getMarketRegime } from "@/lib/studio/snapshot";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function GET() {
  try {
    return Response.json(await getMarketRegime(), {headers:{"Cache-Control":"no-store"}});
  } catch {
    return Response.json({status:"unavailable",reason:"Market regime is temporarily unavailable.",liveExecution:false},{status:503,headers:{"Cache-Control":"no-store"}});
  }
}

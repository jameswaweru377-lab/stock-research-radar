import { systemStatus } from "@/lib/system-status";
export const dynamic = "force-dynamic";
export function GET() {
  return Response.json(systemStatus(), { headers: { "Cache-Control": "no-store, max-age=0", "X-Content-Type-Options": "nosniff" } });
}

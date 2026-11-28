export const dynamic = "force-static";

export function GET() {
  return Response.json({ status: "ok", researchMode: "demo", marketFeed: "unavailable" });
}

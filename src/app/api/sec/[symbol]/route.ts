import { NextResponse } from "next/server";
import { getSecResearch } from "../../../../lib/sec/service";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await context.params;
  const result = await getSecResearch(symbol);
  if (result.status === "unavailable") return NextResponse.json(result, { status: 503 });
  if (result.status === "error") return NextResponse.json(result, { status: 502 });
  return NextResponse.json({
    ...result,
    notes: [
      "SEC facts are reported accounting data, not live market prices.",
      "Ratios are calculated only from period-aligned reported facts; inspect each ratio basis.",
      "Values retain reported units and filing provenance; periods are not silently annualized.",
    ],
  });
}

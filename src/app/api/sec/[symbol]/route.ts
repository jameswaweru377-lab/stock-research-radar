import { NextResponse } from "next/server";
import { readListingSymbols } from "../../../../lib/market/listing-snapshot.server";
import { getSecResearch,getSecResearchByAssociation } from "../../../../lib/sec/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await context.params;
  const overview=new URL(request.url).searchParams.get("overview")==="1";
  const ticker=symbol.toUpperCase();
  // Overview prefers the trusted snapshot's association. When the snapshot carries none, one stock page
  // falls back to SEC's own ticker file (cached six hours) instead of showing no key stats at all.
  const listing=overview?(await readListingSymbols([ticker]))?.rows[0]:undefined;
  const result = overview&&listing?.cik
    ? await getSecResearchByAssociation({cik:listing.cik,symbol:ticker,name:listing.name,exchange:listing.exchange},false,true)
    : await getSecResearch(ticker);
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

import {marketApiFailure} from "../../../../lib/market/api-error";
import { NextResponse } from "next/server";
import { getAlpacaHistory, parseHistoryQuery, toHistoryCsv } from "@/lib/history-feed";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const query = parseHistoryQuery(new URL(request.url).searchParams);
  const headers = { "Cache-Control": "no-store, max-age=0" };
  if (!query) return NextResponse.json({ status: "error", reason: "Provide a single valid symbol, dates from 2016 onward including past US market days only, and at most 1096 calendar days." }, { status: 400, headers });
  try {
    const rows = await getAlpacaHistory(query);
    return new NextResponse(toHistoryCsv(rows), { headers: {
      ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${query.symbol}-IEX-split-adjusted-${query.start}-${query.end}.csv"`,
      "X-Data-Source": "Alpaca IEX (single exchange)", "X-Adjustment-Method": "split", "X-Data-Currency": "USD", "X-Retrieved-At": new Date().toISOString(),
      "X-Data-Limitations": "Price/volume split adjusted; dividends excluded; session coverage may be incomplete",
    } });
  } catch (error) {
    return NextResponse.json({ status: "unavailable", ...marketApiFailure("HISTORY_UNAVAILABLE",error) }, { status: 503, headers });
  }
}

import { NextResponse } from "next/server";
import { privateEnabled } from "@/lib/private-session";
import { getListingSipSessions } from "@/lib/market/listing-sip";
import { listingDisplayQuote } from "@/lib/market/display-quote";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  if (!privateEnabled()) return NextResponse.json({status:"unavailable"}, {status:403});
  const url = new URL(request.url);
  const symbols = [...new Set((url.searchParams.get("symbols") ?? "").split(",").filter(Boolean))].sort();
  if (!symbols.length || symbols.length > 30 || symbols.some(s => !/^[A-Z][A-Z0-9.-]{0,14}$/.test(s))) {
    return NextResponse.json({status:"error",reason:"Provide 1 to 30 valid symbols."}, {status:400});
  }
  const sessions = await getListingSipSessions(symbols);
  const quotes = Object.fromEntries(symbols.flatMap(symbol => {
    const quote = listingDisplayQuote(symbol, sessions[symbol]);
    return quote ? [[symbol,quote]] : [];
  }));
  return NextResponse.json({status:"ok",quotes}, {headers:{"Cache-Control":"private, no-store"}});
}

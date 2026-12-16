import { NextResponse } from "next/server";
import { privateEnabled } from "@/lib/private-session";
import { readListingSymbols } from "@/lib/market/listing-snapshot.server";
import { listingDisplayQuote } from "@/lib/market/display-quote";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  if (!privateEnabled()) return NextResponse.json({status:"unavailable"}, {status:403});
  const url = new URL(request.url);
  const symbols = [...new Set((url.searchParams.get("symbols") ?? "").split(",").filter(Boolean))].sort();
  if (!symbols.length || symbols.length > 30 || symbols.some(s => !/^[A-Z][A-Z0-9.-]{0,14}$/.test(s))) {
    return NextResponse.json({status:"error",reason:"Provide 1 to 30 valid symbols."}, {status:400});
  }
  const snapshot = await readListingSymbols(symbols);
  if(!snapshot)return NextResponse.json({status:"unavailable",reason:"Snapshot quote index is being prepared."},{status:503,headers:{"Cache-Control":"private, no-store"}});
  const quotes = Object.fromEntries(snapshot.rows.flatMap(row => {
    const quote = listingDisplayQuote(row.symbol, row.session);
    return quote && quote.date === snapshot.session ? [[row.symbol,quote]] : [];
  }));
  const companies = Object.fromEntries(snapshot.rows.map(row => [row.symbol, {name: row.name, sector: row.sector ?? null}]));
  return NextResponse.json({status:"ok",quotes,companies}, {headers:{"Cache-Control":"private, no-store"}});
}

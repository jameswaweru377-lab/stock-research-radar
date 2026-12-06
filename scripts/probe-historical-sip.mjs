// Research-only access probe. No orders, live-feed changes or raw data output.
import assert from "node:assert/strict";
const symbols = ["AAPL", "NVDA"];
const start = process.argv[2] ?? "2026-11-05T14:30:00Z";
const end = process.argv[3] ?? "2026-11-05T15:29:59Z";
const key = process.env.ALPACA_API_KEY;
const secret = process.env.ALPACA_API_SECRET;
assert(key && secret, "Set ALPACA_API_KEY and ALPACA_API_SECRET");
assert(Number.isFinite(Date.parse(start)) && Number.isFinite(Date.parse(end)) &&
  Date.parse(start) < Date.parse(end) && Date.parse(end) <= Date.now() - 16 * 60_000,
  "Use a historical interval ending at least 16 minutes ago");
async function request(endpoint, params) {
  const url = new URL("https://data.alpaca.markets/v2/stocks/" + endpoint);
  for (const [k,v] of Object.entries(params)) url.searchParams.set(k,v);
  const response = await fetch(url, {headers: {"APCA-API-KEY-ID": key,
    "APCA-API-SECRET-KEY": secret}, signal: AbortSignal.timeout(30_000)});
  if (!response.ok) throw Error(endpoint + " " + params.feed + ": HTTP " + response.status);
  return response.json();
}
const summary = {};
for (const feed of ["sip", "iex"]) {
  const bars = Object.fromEntries(symbols.map(s => [s, []]));
  let token;
  const seen = new Set();
  do {
    const page = await request("bars", {symbols:symbols.join(","), start,end,feed,
      timeframe:"1Min",adjustment:"raw",limit:"10000", ...(token ? {page_token:token} : {})});
    for (const s of symbols) bars[s].push(...(page.bars?.[s] ?? []));
    token = page.next_page_token;
    if (token) { assert(!seen.has(token), "Repeated pagination token"); seen.add(token); }
  } while (token);
  summary[feed] = Object.fromEntries(symbols.map(s => {
    const rows = bars[s];
    assert(rows.length && rows.every(b => Number.isFinite(b.v) && b.v >= 0 && Number.isFinite(b.n)), "Invalid/empty bars: " + s);
    assert(new Set(rows.map(b => b.t)).size === rows.length, "Duplicate timestamps: " + s);
    return [s,{bars:rows.length,volume:rows.reduce((a,b)=>a+b.v,0),trades:rows.reduce((a,b)=>a+b.n,0)}];
  }));
}
const qEnd = new Date(Math.min(Date.parse(end),Date.parse(start)+3000)).toISOString();
const page = await request("quotes",{symbols:"AAPL",start,end:qEnd,feed:"sip",limit:"100"});
const quotes = page.quotes?.AAPL ?? [];
assert(quotes.length && quotes.every(q => Number.isFinite(q.ap) && Number.isFinite(q.bp)), "Invalid/empty quotes");
console.log(JSON.stringify({start,end,summary,quoteSample:{count:quotes.length,
  truncated:!!page.next_page_token,venues:[...new Set(quotes.flatMap(q=>[q.ax,q.bx]))].sort()},
  qualification:"access-only; not strategy evidence"},null,2));

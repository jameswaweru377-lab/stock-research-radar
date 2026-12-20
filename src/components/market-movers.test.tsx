import { describe, expect, it } from "vitest";
import { fact, type SessionFacts } from "../lib/facts";
import { renderToStaticMarkup } from "react-dom/server";
import { MoversControls, MoversTable, hasReason, openingHours } from "./market-movers";
import { InPlayToday, RiskState } from "./confirmed-risk-observations";

const row = { symbol:"EVRL", name:"Example Common Stock", exchange:"Nasdaq", price:4.10, change:0.50,
  percentChange:13.888889, volume:null, turnover:null, splitAdjusted:false,
  windowMoves:{1:1.10,2:1.20,5:1.25,60:3.45} };

it("shows session Move separately from short intraday windows", () => {
  const markup = renderToStaticMarkup(<MoversTable title="Top gainers" feed="SIP" rows={[
    row, { ...row, symbol:"EXMP", percentChange:NaN },
  ]}/>);
  expect(markup).toContain('<b class="mover-today">+13.89%</b>');
  expect(markup).toContain("+1.10%");
  expect(markup).toContain("+1.25%");
  expect(markup).not.toContain("+1.20%");
  expect(markup).not.toContain("+3.45%");
  expect(markup.match(/Change unavailable/g)).toHaveLength(1);
});

it("scales the session trails by absolute move and keeps loss and missing data distinct", () => {
  const markup = renderToStaticMarkup(<MoversTable title="Top gainers" feed="SIP" rows={[
    {...row, percentChange:100}, {...row, symbol:"DOWN", percentChange:-25},
    {...row, symbol:"FLAT", percentChange:0}, {...row, symbol:"NONE", percentChange:NaN},
  ]}/>);
  expect(markup).toContain("--x:1");
  expect(markup).toContain("--x:0.5");
  expect(markup.match(/--x:0(?:;|")/g)).toHaveLength(2);
  expect(markup).toContain('data-tone="negative"');
  expect(markup).toContain('>−25.00%</b>');
  expect(markup).toContain("Change unavailable");
});

it("keeps both sort actions, chart preview and watchlist in the trail layout", () => {
  const markup = renderToStaticMarkup(<MoversTable title="Top gainers" feed="SIP" rows={[row]} onSelect={()=>{}}/>);
  for (const label of ["Company", "Session change", "Vol. vs normal", "Why", "Watch out", "Preview EVRL chart", "Add EVRL to watchlist"]) expect(markup).toContain(label);
  expect(markup).toContain('href="/stocks/EVRL"');
  expect(markup).toContain('mover-race-identity');
});

it("keeps the empty state without rendering a trail", () => {
  const markup = renderToStaticMarkup(<MoversTable title="Top gainers" feed="SIP" rows={[]}/>);
  expect(markup).toContain("No movers match this view.");
  expect(markup).not.toContain("mover-race-identity");
});

it("keeps the remaining movement windows visible while data is unavailable", () => {
  const markup = renderToStaticMarkup(<MoversTable title="Top gainers" feed="SIP" rows={[
    { ...row, windowMoves: undefined },
  ]}/>);
  expect(markup).toContain("Last 1m · 5m · 15m · 45m");
  expect(markup.match(/class="mover-window-gauge tabular-nums"/g)).toHaveLength(4);
  for (const label of ["Last 1m","Last 5m","Last 15m","Last 45m"]) expect(markup).toContain(label+": not available");
  for (const label of ["Last 2m","Last 10m","Last 30m","Last 1h","Last 2h"]) expect(markup).not.toContain(label);
});

it("renders proportional segmented bars with signed percentages and caps large moves", () => {
  const markup=renderToStaticMarkup(<MoversTable title="Top gainers" feed="SIP" rows={[
    {...row,windowMoves:{1:2.5,5:-4,15:0,45:120}},
  ]}/>);
  for(const [label,value,width] of [["1m","+2.50%","25%"],["5m","−4.00%","40%"],["15m","+0.00%","0%"],["45m","+120.00%","100%"]]){
    expect(markup).toContain('title="Last '+label+': '+value+'"');
    expect(markup).toContain('style="width:'+width+'"');
  }
  expect(markup).toContain('data-tone="negative" title="Last 5m: −4.00%"');
});

it("does not display a gain or loss for non-finite window values", () => {
  const markup=renderToStaticMarkup(<MoversTable title="Top gainers" feed="SIP" rows={[
    {...row,windowMoves:{1:NaN,5:Infinity,15:-Infinity}},
  ]}/>);
  expect(markup.match(/not available"/g)).toHaveLength(4);
  expect(markup.match(/style="width:0%"/g)).toHaveLength(4);
});

it("places search on the left and puts warrants and rights inside the Filter dropdown", () => {
  const markup = renderToStaticMarkup(<MoversControls query="" showSpecial={false}
    onQueryChange={()=>{}} onShowSpecialChange={()=>{}} />);
  const search = markup.indexOf('aria-label="Filter ranked securities"');
  const filter = markup.indexOf('aria-label="Mover filters"');
  expect(search).toBeGreaterThanOrEqual(0);
  expect(filter).toBeGreaterThan(search);
  const dropdown = markup.slice(markup.indexOf("<details"), markup.indexOf("</details>"));
  expect(dropdown).toContain("Show warrants and rights");
  expect(dropdown).toContain("units and securities under $1");
});

it("keeps the In play today explanation concise and scoped to current movers", () => {
  const markup = renderToStaticMarkup(<InPlayToday symbols={["EVRL"]}/>);
  expect(markup).toContain("Opening activity");
  expect(markup).toContain("Not market-wide");
  expect(markup).not.toContain("First five regular-session minutes");
});

it("marks active risk observations with a red alert indicator", () => {
  const markup = renderToStaticMarkup(<RiskState value={true}/>);
  expect(markup).toContain('data-state="active"');
  expect(markup).toContain('class="terminal-risk-alert"');
});

describe("Movers: why it moves and risk notes", () => {
  it("shows volume versus normal, size, the SEC filing behind the move and risk notes", () => {
    const stamp = "2026-12-15T15:00:00Z";
    const facts = {
      change: fact(40, "percent", "SIP", stamp), volume: fact(900000, "shares", "SIP", stamp), relativeVolume: fact(12.4, "multiple", "SIP", stamp),
      normalDayVolume: fact(1240, "percent", "SIP", stamp), dollarVolume: fact(2e6, "USD", "SIP", stamp),
      sharesOutstanding: fact(7_700_000, "shares", "SEC", stamp),
      risk: { checkedAt: stamp, source: "SEC", lossMaking: true, lossYear: "2025-12-31", delisting: null, reverseSplit: { date: "2026-02-24", ratio: "1-for-5" },
        recent: [{ form: "8-K", date: "2026-12-15", items: ["1.01"], label: "Agreement", url: "https://www.sec.gov/Archives/edgar/data/1/2/a.htm" }],
        shareSale: { form: "424B5", date: "2026-12-14", items: [], label: "Share offering prospectus", url: "https://www.sec.gov/b" } },
    } as unknown as SessionFacts;
    const markup = renderToStaticMarkup(<MoversTable title="Top gainers" feed="SIP" rows={[{ ...row, symbol: "ESYN", price: 2, facts }]}/>);
    expect(markup).toContain("Vol. vs normal");
    expect(markup).toContain("12×");
    expect(markup).toContain("$15.4M");
    expect(markup).toContain("tiny");
    expect(markup).toContain('href="https://www.sec.gov/Archives/edgar/data/1/2/a.htm"');
    expect(markup).toContain("Agreement ↗");
    for (const label of ["Loss-making", "Share sale filed 14 Dec", "Reverse split 24 Feb", "Few shares", "Tiny company"]) expect(markup).toContain(label);
    expect(markup).not.toContain("Jumps like this often fade"); // +13.9% is under the tested 20%
    const jumped = renderToStaticMarkup(<MoversTable title="Top gainers" feed="SIP" rows={[{ ...row, symbol: "ESYN", price: 2, percentChange: 40, facts }]}/>);
    expect(jumped).toContain("Jumps like this often fade");
  });
});

it("opens on the tab that matches New York right now", () => {
  expect((["regular","closed","after-hours","pre-market","overnight"] as const).map(openingHours)).toEqual(["today","today","after-hours","extended","extended"]);
});

it("counts a filing, a news story or a tag as a known reason", () => {
  const tag = (kind: "sec" | "news" | "none" | "unknown") => ({ symbol: "EVRL", kind, label: "", detail: "", at: null });
  expect([undefined, tag("none"), tag("unknown"), tag("news"), tag("sec")].map(t => hasReason(row, t))).toEqual([false, false, false, true, true]);
});

describe("Compact Top Gainers", () => {
  it("uses the Cheap Stocks table treatment and puts the sortable Today column at the right edge", () => {
    const markup = renderToStaticMarkup(<MoversTable title="Top gainers" feed="SIP" compactGainers
      rows={[row, {...row, symbol:"AAA", percentChange:30}]} onSelect={()=>{}}/>);
    expect(markup).not.toContain("--x:");
    expect(markup).toContain('class="d-block');
    expect(markup).toContain('class="d-table');
    expect(markup).toMatch(/<button[^>]*>Session change[^]*?<\/button><\/th><\/tr><\/thead>/);
    expect(markup).toMatch(/<td[^>]*><b class="mover-today">\+13\.89%<\/b><\/td><\/tr>/);
    expect(markup.indexOf('href="/stocks/EVRL"')).toBeLessThan(markup.indexOf('href="/stocks/AAA"'));
    expect(markup).toContain("Preview EVRL chart");
    expect(markup).toContain("Add EVRL to watchlist");
  });

  it("uses one placeholder for missing windows, but preserves real zero and signed values", () => {
    const html = (windowMoves?: typeof row.windowMoves) => renderToStaticMarkup(<MoversTable
      title="Top gainers" feed="SIP" compactGainers rows={[{...row, windowMoves}]}/>);
    const missing = html({1:NaN,2:1.20,5:Infinity,60:3.45});
    expect(missing).toMatch(/colSpan="4"[^>]*><span[^>]*aria-label="Intraday changes unavailable"/i);
    expect(missing).not.toContain("mover-window-gauge");
    const available = html({1:0,2:1.20,5:-1.25,60:3.45});
    expect(available).toContain("Last 1m: +0.00%");
    expect(available).toContain("Last 5m: −1.25%");
    expect(available.match(/<th[^>]*>\s*(?:1m|5m|15m|45m)<\/th>/g)).toHaveLength(4);
    expect(available.match(/<td[^>]*data-mover-interval=/g)).toHaveLength(4);
    expect(available).not.toContain("mover-window-gauge");
  });

  it("shows one stable warning and keeps every explanation and link in a disclosure", () => {
    const facts = { risk: {
      lossMaking:true, lossYear:"2025-12-31", delisting:null, reverseSplit:null, recent:[],
      shareSale:{form:"424B5",date:"2026-12-14",items:[],label:"Prospectus",url:"https://www.sec.gov/b"},
    }} as unknown as SessionFacts;
    const markup = renderToStaticMarkup(<MoversTable title="Top gainers" feed="SIP" compactGainers rows={[{...row, facts}]}/>);
    expect(markup).toMatch(/<summary[^>]*>[^]*?Loss-making[^]*?<\/summary>/);
    expect(markup).toMatch(/<details[^>]*>[^]*?href="https:\/\/www\.sec\.gov\/b"[^]*?<\/details>/);
    expect(markup).not.toContain("risk-count");
  });
});

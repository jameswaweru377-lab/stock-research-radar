import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MoversControls, MoversTable } from "./market-movers";
import { InPlayToday, RiskState } from "./confirmed-risk-observations";

const row = { symbol:"EVRL", name:"Example Common Stock", exchange:"Nasdaq", price:4.10, change:0.50,
  percentChange:13.888889, volume:null, turnover:null, splitAdjusted:false,
  windowMoves:{1:1.10,2:1.20,5:1.25,60:3.45} };

it("shows session Move separately from short intraday windows", () => {
  const markup = renderToStaticMarkup(<MoversTable title="Top gainers" feed="SIP" rows={[
    row, { ...row, symbol:"EXMP", percentChange:NaN },
  ]}/>);
  expect(markup).toContain('data-tone="positive">+13.89%</td>');
  expect(markup).toContain("+1.10%");
  expect(markup).toContain("+1.20%");
  expect(markup).toContain("+1.25%");
  expect(markup).toContain("+3.45%");
  expect(markup.match(/Change unavailable/g)).toHaveLength(1);
});

it("keeps every movement window visible while data is unavailable", () => {
  const markup = renderToStaticMarkup(<MoversTable title="Top gainers" feed="SIP" rows={[
    { ...row, windowMoves: undefined },
  ]}/>);
  for (const label of ["1m","2m","5m","10m","15m","30m","45m","1h","2h"]) {
    expect(markup).toContain(">"+label+"<span aria-hidden=\"true\"></span></button></th>");
  }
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

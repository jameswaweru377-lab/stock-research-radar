import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MoversTable } from "./market-movers";

it("shows the same daily move used to rank SIP gainers, independently of intraday windows", () => {
  const row = { symbol:"EVRL", name:"Example Common Stock", exchange:"Nasdaq", price:4.10, change:0.50,
    percentChange:13.888889, volume:null, turnover:null, splitAdjusted:false, windowMoves:{5:1.25,60:3.45} };
  const markup = renderToStaticMarkup(<MoversTable title="Top gainers" feed="SIP" rows={[
    row, { ...row, symbol:"EXMP", percentChange:NaN },
  ]}/>);
  expect(markup).toContain('data-tone="positive">+13.89%</td>');
  expect(markup).toContain("+1.25%");
  expect(markup).toContain("+3.45%");
  expect(markup.match(/Change unavailable/g)).toHaveLength(1);
});

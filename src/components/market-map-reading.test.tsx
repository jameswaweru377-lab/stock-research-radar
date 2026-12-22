import { it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CompanyMap } from "./market-map";
import { marketMapGroups } from "../lib/market/market-map";
import { heatTone } from "../lib/market/heat-tone";

it("renders performance colours with readable sector labels and missing evidence", () => {
  const data = {session:"2026-12-21",groups:marketMapGroups([
    {symbol:"AAPL",name:"Apple",marketCap:30,session:{change:5}},
    {symbol:"NVDA",name:"NVIDIA",marketCap:20,session:{change:1}},
    {symbol:"JPM",name:"JPM",marketCap:10,session:{change:1}},
  ])};
  const result=renderToStaticMarkup(<CompanyMap data={data} moves={{
    AAPL:{change:-2,asOf:"2026-12-22T15:04:00Z",source:"iex"},
    NVDA:{change:2,asOf:"2026-12-22T14:49:00Z",source:"delayed_sip"},
    JPM:{change:null,asOf:null,source:"unavailable"},
  }}/>);
  expect(result).toContain(heatTone(-2,3).k);
  expect(result).toContain(heatTone(2,3).k);
  expect(result).toContain(heatTone(null).k);
  expect(result).toContain("Alpaca SIP (15 min delayed)");
  expect(result).toContain("Technology");
  expect(result).toContain("Finance");
  expect(result).toContain("Technology companies");
  expect(result).toContain("Finance companies");
  expect(result).toContain("2/2 prices");
  expect(result).toContain("0/1 prices");
  expect(result).toContain("market-cap weighted move of displayed stocks only");
  expect(result).toContain("data-sector=\"tech\"");
  expect(result).toContain("data-sector=\"money\"");
  expect(result).toContain("Unavailable");
  expect(result).not.toContain("+5.0%");
});

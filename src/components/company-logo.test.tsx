import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CompanyLogo, companyLogoUrls } from "./company-logo";

it("uses ticker URLs in provider order for stocks and ETFs", () => {
  expect(companyLogoUrls(" spy ", "client", "backup")).toEqual([
    "https://cdn.brandfetch.io/ticker/SPY/w/64/h/64/fallback/lettermark?c=client",
    "https://img.logo.dev/ticker/SPY?token=backup&size=64&fallback=404",
  ]);
  expect(companyLogoUrls("__proto__", "client", "backup")).toEqual([]);
});

it("starts with the decorative letter badge", () => {
  const html=renderToStaticMarkup(<CompanyLogo symbol="AAPL" size={24}/>);
  expect(html).toContain('aria-hidden="true"');
  expect(html).toContain('data-brand="fallback"');
  expect(html).toContain(">AA<");
});

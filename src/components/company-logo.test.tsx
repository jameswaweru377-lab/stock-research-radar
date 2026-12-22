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

it("starts with the whole ticker as the badge, so AMD and Amrize never both read AM", () => {
  const html=renderToStaticMarkup(<CompanyLogo symbol="AAPL" size={24}/>);
  expect(html).toContain('aria-hidden="true"');
  expect(html).toContain('data-brand="fallback"');
  expect(html).toContain(">AAPL<");
  expect(renderToStaticMarkup(<CompanyLogo symbol="AMD" size={24}/>)).toContain(">AMD<");
});

it("defers external logo requests until client visibility is observed", async () => {
  const { vi }=await import("vitest");
  vi.stubEnv("NEXT_PUBLIC_BRANDFETCH_CLIENT_ID","test-client");
  vi.resetModules();
  try {
    const {CompanyLogo,companyLogoUrls}=await import("./company-logo");
    expect(companyLogoUrls("NVDA")[0]).toContain("c=test-client");
    expect(renderToStaticMarkup(<CompanyLogo symbol="NVDA"/>)).not.toContain("<img");
  } finally {vi.unstubAllEnvs();vi.resetModules();}
});

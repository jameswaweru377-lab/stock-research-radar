import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CompanyLogo, companyLogoUrl } from "./company-logo";
import { researchSymbols } from "../lib/data/seed";

describe("company logo coverage", () => {
  it("maps every tracked stock to a public company-domain favicon", () => {
    for (const symbol of researchSymbols) {
      const url = companyLogoUrl(symbol);
      expect(url).toMatch(/^https:\/\/www\.google\.com\/s2\/favicons\?domain=/);
    }
    expect(companyLogoUrl("googl")).toContain("domain=google.com");
    expect(companyLogoUrl("GOOG")).toBe(companyLogoUrl("GOOGL"));
  });
  it("never guesses unknown domains", () => {
    expect(companyLogoUrl("UNKNOWN-SYMBOL")).toBeNull();
    expect(companyLogoUrl("__proto__")).toBeNull();
    const html = renderToStaticMarkup(<CompanyLogo symbol="XYZ" />);
    expect(html).toContain('data-brand="fallback"');
    expect(html).not.toContain("<img");
  });
  it("renders an accessible decorative image and fallback", () => {
    const html = renderToStaticMarkup(<CompanyLogo symbol="AAPL" size={32}/>);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('alt=""');
    expect(html).toContain("apple.com");
  });
});

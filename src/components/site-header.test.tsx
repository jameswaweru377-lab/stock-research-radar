import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SiteHeader } from "./site-header";

const navigation = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname }));

describe("research workspace navigation", () => {
  it("keeps the research board within the advanced navigation menu", () => {
    navigation.pathname = "/research-board";
    const markup = renderToStaticMarkup(<SiteHeader />);
    expect(markup).toContain('href="/research-board"');
    expect(markup).toMatch(/aria-current="page"[^>]*href="\/research-board"/);
    expect(markup).toContain('aria-label="Advanced navigation"');
    expect(markup).not.toContain('aria-label="Quick navigation"');
  });

  it("exposes every new research route and identifies the selected page", () => {
    for (const href of ["/discover", "/history", "/portfolio", "/reports", "/market-data", "/market-analysis", "/nightly", "/notifications", "/account", "/developments", "/strategy-lab", "/data-coverage", "/market-discovery", "/calendar"]) {
      navigation.pathname = href;
      const markup = renderToStaticMarkup(<SiteHeader />);
      expect(markup).toContain(`href="${href}"`);
      expect(markup).toContain(`aria-current="page" href="${href}"`);
    }
  });

  it("keeps the screener active while viewing a company profile", () => {
    navigation.pathname = "/stocks/EXEL";
    expect(renderToStaticMarkup(<SiteHeader />)).toMatch(/aria-current="page"[^>]*href="\/screener"/);
  });

  it("keeps Markets selected on the cryptocurrency tab and its dedicated chart", () => {
    for (const path of ["/crypto-markets","/chart/crypto/BTC-USD"]) {
      navigation.pathname=path;
      expect(renderToStaticMarkup(<SiteHeader />)).toMatch(/data-workspace-active="true"[^>]*href="\/market-analysis"/);
    }
  });

  it("exposes a collapsed advanced navigation control and global search", () => {
    navigation.pathname = "/";
    const markup = renderToStaticMarkup(<SiteHeader />);
    expect(markup).toContain('aria-label="Open navigation"');
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain('aria-controls="mobile-navigation"');
    expect(markup).toContain('action="/screener"');
    expect(markup).toContain('name="q"');
    expect(markup).toContain('aria-label="Toggle light or dark theme"');
  });
});

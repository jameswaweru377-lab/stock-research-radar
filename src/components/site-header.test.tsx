import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SiteHeader } from "./site-header";

const navigation = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname }));

describe("research workspace navigation", () => {
  it("links to the research board, including from quick navigation", () => {
    navigation.pathname = "/research-board";
    const markup = renderToStaticMarkup(<SiteHeader />);
    expect(markup).toContain('href="/research-board"');
    expect(markup).toMatch(/aria-current="page"[^>]*href="\/research-board"/);
    expect(markup.match(/href="\/research-board"/g)?.length).toBeGreaterThan(1);
  });

  it("exposes every new research route and identifies the selected page", () => {
    for (const href of ["/history", "/portfolio", "/reports", "/market-data", "/market-analysis", "/nightly", "/notifications", "/account"]) {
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

  it("exposes a collapsed mobile navigation control and global search", () => {
    navigation.pathname = "/";
    const markup = renderToStaticMarkup(<SiteHeader />);
    expect(markup).toContain('aria-label="Open navigation"');
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain('aria-controls="mobile-navigation"');
    expect(markup).toContain('action="/screener"');
    expect(markup).toContain('name="q"');
  });
});

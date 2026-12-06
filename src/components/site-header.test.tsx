import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SiteShell } from "./site-shell";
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
    for (const href of ["/discover", "/history", "/portfolio", "/reports", "/market-data", "/market-analysis", "/nightly", "/notifications", "/developments", "/strategy-lab", "/data-coverage", "/market-discovery", "/calendar"]) {
      navigation.pathname = href;
      const markup = renderToStaticMarkup(<SiteHeader />);
      expect(markup).toContain(`href="${href}"`);
      expect(markup).toContain(`aria-current="page" href="${href}"`);
    }
  });

  it("exposes Account & sync through the sidebar and Settings in the header", () => {
    navigation.pathname = "/account";
    expect(renderToStaticMarkup(<SiteShell><p>Settings content</p></SiteShell>))
      .toMatch(/aria-label="Account &amp; sync"[^>]*aria-current="page" href="\/account"/);
  });

  it("restores Markets in the desktop and mobile primary navigation", () => {
    navigation.pathname="/market-analysis";
    const markup=renderToStaticMarkup(<SiteShell><p>Markets content</p></SiteShell>);
    const desktop=markup.split('aria-label="Desktop primary"')[1].split("</nav>")[0];
    const mobile=markup.split('aria-label="Mobile primary"')[1].split("</nav>")[0];
    const labels=(nav:string)=>[...nav.matchAll(/aria-label="([^"]+)"/g)].map(match=>match[1]);
    expect(labels(desktop)).toEqual(["Overview","Markets","Movers","Charts","Momentum","Watchlist"]);
    expect(labels(mobile.split("<details")[0])).toEqual(["Overview","Markets","Movers","Charts","Watchlist"]);
    expect(labels(mobile.split("<details")[1])).toEqual(["Momentum"]);
    expect(mobile).toContain(">More</span>");
    for(const nav of [desktop,mobile])expect(nav).toMatch(/aria-label="Markets" aria-current="page" href="\/market-analysis"/);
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
    expect(markup).toContain('aria-label="Open Research menu"');
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain('aria-controls="mobile-navigation"');
    expect(markup).toContain('action="/screener"');
    expect(markup).toContain('name="q"');
    expect(markup).toContain('aria-label="Toggle light or dark theme"');
  });
});

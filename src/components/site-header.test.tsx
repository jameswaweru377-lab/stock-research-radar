import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SiteShell } from "./site-shell";
import { activeNav, SiteHeader } from "./site-header";

const navigation = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname, useRouter: () => ({push:vi.fn()}) }));

describe("research workspace navigation", () => {
  it("removes the Research button and hidden advanced navigation", () => {
    navigation.pathname = "/";
    const markup = renderToStaticMarkup(<SiteHeader />);
    expect(markup).not.toContain('aria-label="Open Research menu"');
    expect(markup).not.toContain('aria-label="Advanced navigation"');
    expect(markup).not.toContain(">Research</button>");
  });

  it("orders search, Notifications, theme and profile from left to right", () => {
    const markup = renderToStaticMarkup(<SiteHeader />);
    const positions = ['aria-label="Search stocks"', 'aria-label="Notifications"', 'aria-label="Toggle light or dark theme"', 'aria-label="Sign in"'].map(label => markup.indexOf(label));
    expect(positions.every(position => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it("has one top menu on every page, with every main page in it", () => {
    navigation.pathname = "/market-analysis";
    const markup = renderToStaticMarkup(<SiteShell><p>Markets content</p></SiteShell>);
    const menu = markup.split('aria-label="Main"')[1].split("</nav>")[0];
    expect([...menu.matchAll(/href="([^"]+)"/g)].map(match => match[1])).toEqual(["/", "/market-analysis", "/market-movers", "/screener", "/ranked", "/watchlist", "/portfolio", "/calendar", "/reports", "/tools"]);
    expect(menu).toMatch(/aria-current="page" href="\/market-analysis"/);
    expect(menu.match(/aria-current/g)).toHaveLength(1);
    expect(markup).toContain('href="#content"');
  });

  it("lands on My Holdings only when private site mode is enabled", () => {
    navigation.pathname = "/my-investment";
    const markup = renderToStaticMarkup(<SiteShell privatePortfolio><p>Holdings</p></SiteShell>);
    const menu = markup.split('aria-label="Main"')[1].split("</nav>")[0];
    expect(menu).toMatch(/aria-current="page" href="\/my-investment">Portfolio/);
    expect(activeNav("/portfolio")).toBe("/portfolio");
  });

  it("lights the nearest menu item for pages that are not in the menu", () => {
    expect(activeNav("/stocks/NVDA")).toBe("/market-analysis");
    expect(activeNav("/market-movers")).toBe("/market-movers");
    expect(activeNav("/screener")).toBe("/screener");
    expect(activeNav("/nightly")).toBe("/reports");
    expect(activeNav("/account")).toBe("/tools");
  });

  it("keeps global search and theme controls without a Research menu", () => {
    navigation.pathname = "/";
    const markup = renderToStaticMarkup(<SiteHeader />);
    expect(markup).not.toContain('action="/screener"');
    expect(markup).toContain('placeholder="Company or ticker"');
    expect(markup).toContain("Open a matching stock");
    expect(markup).toContain('name="q"');
    expect(markup).toContain('aria-label="Toggle light or dark theme"');
    expect(markup).not.toContain('aria-label="Open Research menu"');
  });
});

it("offers the shilling switch in the header and, for phones, in the footer",()=>{
 navigation.pathname="/ranked";
 const markup=renderToStaticMarkup(<SiteShell><p>Ranked</p></SiteShell>);
 expect(markup.match(/aria-label="Prices in USD/g)).toHaveLength(2);
 expect(markup.split("<footer")[1]).toContain('aria-label="Prices in USD');
 navigation.pathname="/";
});

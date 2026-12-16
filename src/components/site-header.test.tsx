import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SiteShell } from "./site-shell";
import { SiteHeader } from "./site-header";

const navigation = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname }));

describe("research workspace navigation", () => {
  it("removes the Research button and hidden advanced navigation", () => {
    navigation.pathname = "/";
    const markup = renderToStaticMarkup(<SiteHeader />);
    expect(markup).not.toContain('aria-label="Open Research menu"');
    expect(markup).not.toContain('aria-label="Advanced navigation"');
    expect(markup).not.toContain(">Research</button>");
  });

  it("orders profile, Settings, theme and Notifications from right to left", () => {
    const markup = renderToStaticMarkup(<SiteHeader />);
    const positions = [
      markup.indexOf('aria-label="Sign in"'),
      markup.indexOf('aria-label="Settings"'),
      markup.indexOf('aria-label="Toggle light or dark theme"'),
      markup.indexOf('aria-label="Notifications"'),
    ];
    expect(positions.every(position => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => b - a));
  });

  it("exposes Account & sync through the sidebar and Settings in the header", () => {
    navigation.pathname = "/account";
    const markup = renderToStaticMarkup(<SiteShell><p>Settings content</p></SiteShell>);
    expect(markup).toMatch(/aria-label="Account &amp; sync"[^>]*aria-current="page" href="\/account"/);
    expect(markup).toContain('aria-label="Settings"');
  });

  it("restores Markets in the desktop and mobile primary navigation", () => {
    navigation.pathname="/market-analysis";
    const markup=renderToStaticMarkup(<SiteShell><p>Markets content</p></SiteShell>);
    const desktop=markup.split('aria-label="Desktop primary"')[1].split("</nav>")[0];
    const mobile=markup.split('aria-label="Mobile primary"')[1].split("</nav>")[0];
    const labels=(nav:string)=>[...nav.matchAll(/aria-label="([^"]+)"/g)].map(match=>match[1]);
    expect(labels(desktop)).toEqual(["Overview","Ranked","Markets","Movers","Watchlist","Account Sync","Portfolio","Reports","Research Tools","Settings","Display currency: USD — US dollar"]);
    expect(labels(mobile.split("<details")[0])).toEqual(["Overview","Markets","Movers","Charts","Watchlist"]);
    expect(labels(mobile.split("<details")[1])).toEqual(["Ranked","Tools"]);
    expect(mobile).toContain(">More</span>");
    expect(markup).toContain('aria-label="Collapse sidebar"');
    expect(markup).not.toContain('aria-label="Main navigation" class="radar-topnav"');
    for(const nav of [desktop,mobile])expect(nav).toMatch(/aria-label="Markets" aria-current="page" href="\/market-analysis"/);
  });

  it("keeps Markets selected on the cryptocurrency tab and its dedicated chart", () => {
    for (const path of ["/crypto-markets","/chart/crypto/BTC-USD"]) {
      navigation.pathname=path;
      expect(renderToStaticMarkup(<SiteHeader />)).toMatch(/data-workspace-active="true"[^>]*href="\/market-analysis"/);
    }
  });

  it("keeps global search and theme controls without a Research menu", () => {
    navigation.pathname = "/";
    const markup = renderToStaticMarkup(<SiteHeader />);
    expect(markup).toContain('action="/screener"');
    expect(markup).toContain('name="q"');
    expect(markup).toContain('aria-label="Toggle light or dark theme"');
    expect(markup).not.toContain('aria-label="Open Research menu"');
  });
});

it("Ranked keeps the sidebar toggle and two synced currency selectors",()=>{
 navigation.pathname="/ranked";
 const markup=renderToStaticMarkup(<SiteShell><p>Ranked</p></SiteShell>);
 expect(markup).toContain('aria-label="Collapse sidebar"');
 expect(markup.match(/aria-label="Display currency/g)?.length).toBeGreaterThanOrEqual(1);
 expect(markup.match(/>KES<\/button>/g)?.length).toBeGreaterThanOrEqual(1);
 navigation.pathname="/";
});

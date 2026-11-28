"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState, useSyncExternalStore } from "react";

const navigation = [
  { href: "/", label: "Overview", icon: "overview" },
  { href: "/research-board", label: "Research board", icon: "board" },
  { href: "/screener", label: "Screener", icon: "screener" },
  { href: "/history", label: "History", icon: "history" },
  { href: "/market-data", label: "Market data", icon: "market-data" },
  { href: "/market-analysis", label: "Market analysis", icon: "analysis" },
  { href: "/strategy-lab", label: "Strategy lab", icon: "lab" },
  { href: "/portfolio", label: "Paper portfolio", icon: "portfolio" },
  { href: "/reports", label: "Reports", icon: "reports" },
  { href: "/nightly", label: "Nightly review", icon: "nightly" },
  { href: "/notifications", label: "Notifications", icon: "bell" },
  { href: "/account", label: "Account & sync", icon: "account" },
  { href: "/watchlist", label: "Watchlist", icon: "watchlist" },
  { href: "/data-coverage", label: "Data coverage", icon: "coverage" },
] as const;

type IconName = typeof navigation[number]["icon"] | "search" | "menu" | "close" | "sun" | "moon" | "radar";

function RadarIcon({ name }: { name: IconName }) {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {name === "radar" && <><path d="M20.3 9.5a8.5 8.5 0 1 1-5.8-5.8M16.6 11.7a4.6 4.6 0 1 1-4.3-4.3M12 12l7.5-7.5"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="20" cy="4" r="1.3" fill="currentColor" stroke="none"/></>}
      {name === "overview" && <><rect x="3.5" y="3.5" width="7" height="7" rx="1.4"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.4"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.4"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.4"/></>}
      {name === "board" && <><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M9.2 4.5v15M14.8 4.5v15M6.2 8.5v4M12 8.5v7M17.7 8.5v3"/></>}
      {name === "screener" && <><path d="M4 19h16M5.5 15.5l4.4-5.2 4 2.8L19 6.5M15.4 6.5H19v3.6"/></>}
      {name === "market-data" && <><ellipse cx="12" cy="5" rx="7" ry="3"/><path d="M5 5v7c0 1.7 3.1 3 7 3s7-1.3 7-3V5M5 12v7c0 1.7 3.1 3 7 3s7-1.3 7-3v-7"/></>}
      {name === "analysis" && <><path d="M4 18h16M6 15l5-6 4 3 5-7M16 5h4v4"/></>}
      {name === "nightly" && <><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2M4 4l2 2M20 4l-2 2"/></>}
      {name === "bell" && <><path d="M6 10a6 6 0 0 1 12 0v3l2 3H4l2-3v-3M10 19a2 2 0 0 0 4 0"/></>}
      {name === "account" && <><circle cx="12" cy="8" r="3.5"/><path d="M4.5 20v-2a5 5 0 0 1 5-5h5a5 5 0 0 1 5 5v2"/></>}
      {name === "history" && <><path d="M4 19h16M6 16V6M10 13V8M14 16V4M18 10V5"/><path d="M3 4v16"/></>}
      {name === "portfolio" && <><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V4h8v3M3 12h18M10 12v3h4v-3"/></>}
      {name === "reports" && <><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h4"/></>}
      {name === "lab" && <><path d="M9 3h6M10 3v7l-5.5 8.5a1.8 1.8 0 0 0 1.5 2.7h12a1.8 1.8 0 0 0 1.5-2.7L14 10V3M7.5 15h9"/><circle cx="11" cy="17.5" r=".5"/></>}
      {name === "watchlist" && <path d="m12 3.5 2.5 5.3 5.8.7-4.2 4.2 1.1 5.8-5.2-2.8-5.2 2.8 1.1-5.8-4.2-4.2 5.8-.7L12 3.5Z"/>}
      {name === "coverage" && <><rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></>}
      {name === "search" && <><circle cx="10.7" cy="10.7" r="6.6"/><path d="m16 16 4 4"/></>}
      {name === "menu" && <path d="M4 7h16M4 12h16M4 17h16"/>}
      {name === "close" && <path d="m6 6 12 12M18 6 6 18"/>}
      {name === "sun" && <><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></>}
      {name === "moon" && <path d="M20.1 15.2A8.8 8.8 0 0 1 8.8 3.9 8.9 8.9 0 1 0 20.1 15.2Z"/>}
    </svg>
  );
}

function isCurrent(pathname: string, href: string): boolean {
  return pathname === href || (href === "/screener" && pathname.startsWith("/stocks/"));
}

function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

function isDarkTheme() {
  return document.documentElement.dataset.theme === "dark";
}

export function SiteHeader() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileTrigger = useRef<HTMLButtonElement>(null);
  const darkTheme = useSyncExternalStore(subscribeTheme, isDarkTheme, () => false);

  function toggleTheme() {
    const root = document.documentElement;
    const nextTheme = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = nextTheme;
    try { localStorage.setItem("radar.theme", nextTheme); } catch { /* the current tab still updates */ }
  }

  return (
    <>
      <header className="radar-topbar sticky top-0 z-40" onKeyDown={(event) => {
        if (event.key === "Escape" && mobileOpen) {
          setMobileOpen(false);
          mobileTrigger.current?.focus();
        }
      }}>
        <div className="wrap radar-topbar-inner">
          <Link href="/" className="radar-brand" onClick={() => setMobileOpen(false)}>
            <span aria-hidden="true" className="radar-brand-mark"><RadarIcon name="radar" /></span>
            <span className="radar-brand-text">
              <span>Stock Research Radar</span>
              <span className="radar-brand-note">US equity workspace</span>
            </span>
          </Link>
          <nav aria-label="Main navigation" className="radar-topnav">
            {navigation.filter(item => ["/", "/research-board", "/screener", "/strategy-lab"].includes(item.href)).map(({ href, label }) => (
              <Link key={href} href={href} className="radar-nav-link" aria-current={isCurrent(pathname, href) ? "page" : undefined}>
                {label}
              </Link>
            ))}
          </nav>
          <div className="radar-utilities">
            <button className="radar-icon-button" type="button" onClick={toggleTheme} aria-label="Toggle light or dark theme" title={darkTheme ? "Switch to light theme" : "Switch to dark theme"} aria-pressed={darkTheme}>
              <span className="radar-theme-moon"><RadarIcon name="moon" /></span>
              <span className="radar-theme-sun"><RadarIcon name="sun" /></span>
            </button>
            <button ref={mobileTrigger} className="radar-icon-button radar-menu-toggle" type="button" onClick={() => setMobileOpen(open => !open)} aria-label={mobileOpen ? "Close navigation" : "Open navigation"} aria-expanded={mobileOpen} aria-controls="mobile-navigation">
              <RadarIcon name={mobileOpen ? "close" : "menu"} />
            </button>
          </div>
          <form action="/screener" className="radar-search" role="search" aria-label="Search research names">
            <label htmlFor="global-search" className="sr-only">Find a symbol or company</label>
            <input id="global-search" name="q" type="search" placeholder="Search symbol or company" maxLength={80} />
            <button type="submit" aria-label="Search"><RadarIcon name="search" /></button>
          </form>
          <nav id="mobile-navigation" aria-label="Mobile navigation" className="radar-mobile-nav" hidden={!mobileOpen}>
            {navigation.map(({ href, label, icon }) => (
              <Link key={href} href={href} className="radar-nav-link" aria-current={isCurrent(pathname, href) ? "page" : undefined} onClick={() => setMobileOpen(false)}>
                <RadarIcon name={icon} /> {label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <nav className="radar-rail" aria-label="Quick navigation">
        {navigation.filter(item => ["/", "/research-board", "/screener", "/history", "/market-analysis", "/strategy-lab", "/portfolio", "/reports", "/account", "/data-coverage"].includes(item.href)).map(({ href, label, icon }) => (
          <Link key={href} href={href} aria-label={label} title={label} aria-current={isCurrent(pathname, href) ? "page" : undefined}>
            <RadarIcon name={icon} />
          </Link>
        ))}
      </nav>
    </>
  );
}

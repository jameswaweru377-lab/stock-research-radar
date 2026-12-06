"use client";

import { AccountProfile } from "./account-profile";
import { CurrencySelector } from "./currency";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState, useSyncExternalStore } from "react";
import { marketSessionOpen } from "../lib/studio/market-session";
import { workspaceForPath } from "../lib/studio/workspace-navigation";

const navigation = [
  { href: "/", label: "Overview", icon: "overview" },
  { href: "/market-discovery", label: "Daily market discovery", icon: "analysis" },
  { href: "/market-movers", label: "Market Movers", icon: "analysis" },
  { href: "/momentum-radar", label: "Momentum Radar", icon: "analysis" },
  { href: "/calendar", label: "Earnings calendar", icon: "nightly" },
  { href: "/discover", label: "Discover US listings", icon: "search" },
  { href: "/research-board", label: "Research board", icon: "board" },
  { href: "/screener", label: "Screener", icon: "screener" },
  { href: "/history", label: "History", icon: "history" },
  { href: "/market-data", label: "Market data", icon: "market-data" },
  { href: "/market-analysis", label: "US stocks", icon: "analysis" },
  { href: "/strategy-lab", label: "Strategy lab", icon: "lab" },
  { href: "/portfolio", label: "Paper portfolio", icon: "portfolio" },
  { href: "/my-investment", label: "My Investment", icon: "portfolio" },
  { href: "/reports", label: "Reports", icon: "reports" },
  { href: "/developments", label: "Latest developments", icon: "reports" },
  { href: "/nightly", label: "Nightly review", icon: "nightly" },
  { href: "/notifications", label: "Notifications", icon: "bell" },
  { href: "/account", label: "Account & sync", icon: "account" },
  { href: "/watchlist", label: "Watchlist", icon: "watchlist" },
  { href: "/data-coverage", label: "Data coverage", icon: "coverage" },
] as const;

const mainNavigation = [
  { href: "/", label: "Overview" },
  { href: "/market-analysis", label: "Markets" },
  { href: "/momentum-radar", label: "Momentum Radar" },
  { href: "/market-movers", label: "Market Movers" },
  { href: "/watchlist", label: "Watchlist" },
] as const;

type IconName = typeof navigation[number]["icon"] | "search" | "menu" | "close" | "sun" | "moon" | "radar";

function RadarIcon({ name }: { name: IconName }) {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {name === "radar" && <><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/><path d="M12 12 19 5"/></>}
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
      {name === "menu" && <><path d="M10 3h4l.5 2.5 2 .9 2.2-1.2 2.2 3.8-1.9 1.7.1 2.3 1.8 1.6-2.2 3.8-2.4-.8-2 .9-.5 2.5h-4l-.5-2.5-2-.9-2.4.8-2.2-3.8 1.8-1.6.1-2.3L3 9l2.2-3.8 2.2 1.2 2-.9L10 3Z"/><circle cx="12" cy="12" r="3.2"/></>}
      {name === "close" && <path d="m6 6 12 12M18 6 6 18"/>}
      {name === "sun" && <><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></>}
      {name === "moon" && <path d="M20.1 15.2A8.8 8.8 0 0 1 8.8 3.9 8.9 8.9 0 1 0 20.1 15.2Z"/>}
    </svg>
  );
}

function isCurrent(pathname: string, href: string): boolean {
  return pathname === href || (href === "/discover" && pathname.startsWith("/discover/")) || (href === "/screener" && pathname.startsWith("/stocks/"));
}

function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

function isDarkTheme() {
  return document.documentElement.dataset.theme === "dark";
}

function subscribeMarketStatus(notify: () => void) {
  const timer = window.setInterval(notify, 15_000);
  return () => window.clearInterval(timer);
}
const readMarketStatus = () => marketSessionOpen(new Date());

export function SiteHeader({title}: {title?: string} = {}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const searchDialog = useRef<HTMLDialogElement>(null);
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const mobileTrigger = useRef<HTMLButtonElement>(null);
  const marketOpen = useSyncExternalStore(subscribeMarketStatus, readMarketStatus, () => null);
  const darkTheme = useSyncExternalStore(subscribeTheme, isDarkTheme, () => false);

  function toggleTheme() {
    const root = document.documentElement;
    const nextTheme = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = nextTheme;
    try { localStorage.setItem("radar.theme", nextTheme); } catch { /* the current tab still updates */ }
  }

  return (
    <header className="radar-topbar sticky top-0 z-40" onKeyDown={(event) => {
      if (event.key === "Escape" && mobileOpen) {
        setMobileOpen(false);
        mobileTrigger.current?.focus();
      }
    }}>
      <div className="radar-topbar-line">
        <div className="wrap radar-topbar-inner">
          {title && <div className="terminal-toolbar-heading">
            <span className="terminal-toolbar-title" aria-hidden="true">{title}</span>
            {(title==="Overview" || title==="Markets" || title==="Charts") && marketOpen !== null &&
              <span className="terminal-toolbar-subtitle terminal-market-indicator" data-open={marketOpen}>US regular market {marketOpen ? "open" : "closed"}</span>}
          </div>}
          <Link href="/" className="radar-brand" onClick={() => setMobileOpen(false)}>
            <span aria-hidden="true" className="radar-brand-mark"><RadarIcon name="radar" /></span>
            <span className="radar-brand-text">Stock Research Radar</span>
          </Link>
          <span className="radar-brand-note">Personal US Stocks Research</span>
      <div className="radar-navigation-line">
        <nav aria-label="Main navigation" className="radar-topnav">
          {mainNavigation.map(({ href, label }) => (
            <Link key={href} href={href} prefetch={href === "/market-movers" ? false : undefined} className="radar-nav-link" aria-current={isCurrent(pathname, href) ? "page" : undefined} data-workspace-active={!isCurrent(pathname, href) && workspaceForPath(pathname)?.primary === href ? "true" : undefined} onClick={() => setMobileOpen(false)}>
              {label}
            </Link>
          ))}
        </nav>
        <span className="radar-nav-note">Research Studio <span aria-hidden="true">/</span> No live trading</span>
      </div>
          <div className="radar-utilities">
            <button ref={searchTrigger} type="button" className="radar-icon-button" aria-label="Search stocks" title="Search stocks" onClick={() => { searchDialog.current?.showModal(); searchDialog.current?.querySelector("input")?.focus(); }}><RadarIcon name="search" /><span className="sage-search-label">Search symbol or company…</span></button>
            <dialog ref={searchDialog} aria-label="Search stocks" onClose={() => searchTrigger.current?.focus()} className="m-auto w-[min(92vw,32rem)] rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4 text-[var(--ink)] backdrop:bg-black/50">
              <div className="mb-3 flex items-center justify-between"><strong>Search stocks</strong><button type="button" className="radar-icon-button" aria-label="Close search" onClick={() => searchDialog.current?.close()}><RadarIcon name="close" /></button></div>
              <form action="/screener" role="search" className="flex gap-2" onSubmit={() => searchDialog.current?.close()}>
                <label htmlFor="global-search" className="sr-only">Find a symbol or company</label>
                <input className="control terminal-theme-control min-w-0 flex-1" id="global-search" name="q" type="search" placeholder="Company or ticker..." maxLength={80} required />
                <button className="action" type="submit">Search</button>
              </form>
            </dialog>
            <CurrencySelector />
            <Link href="/notifications" className="radar-icon-button" aria-label="Notifications" title="Notifications" aria-current={isCurrent(pathname,"/notifications") ? "page" : undefined} onClick={() => setMobileOpen(false)}>
              <RadarIcon name="bell" />
            </Link>
            <AccountProfile />
            <Link href="/account" className="radar-icon-button radar-settings-button" aria-label="Settings" title="Settings"><RadarIcon name="menu"/></Link>
            <button className="radar-icon-button" type="button" onClick={toggleTheme} aria-label="Toggle light or dark theme" title={darkTheme ? "Switch to light theme" : "Switch to dark theme"} aria-pressed={darkTheme}>
              <span className="radar-theme-moon"><RadarIcon name="moon" /></span>
              <span className="radar-theme-sun"><RadarIcon name="sun" /></span>
            </button>
            <button ref={mobileTrigger} className="radar-icon-button radar-menu-toggle" type="button" onClick={() => setMobileOpen(open => !open)} aria-label={mobileOpen ? "Close Research menu" : "Open Research menu"} aria-expanded={mobileOpen} aria-controls="mobile-navigation" title="More research tools and settings">
              Research
            </button>
          </div>
          <nav id="mobile-navigation" aria-label="Advanced navigation" className="radar-mobile-nav" hidden={!mobileOpen}>

            {navigation.filter(({href}) => !["/","/market-movers","/momentum-radar","/watchlist","/notifications","/account"].includes(href)).map(({ href, label, icon }) => (
              <Link key={href} href={href} prefetch={href === "/market-discovery" || href === "/calendar" ? false : undefined} className="radar-nav-link" aria-current={isCurrent(pathname, href) ? "page" : undefined} onClick={() => setMobileOpen(false)}>
                <RadarIcon name={icon} /> {label}
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </header>
  );
}

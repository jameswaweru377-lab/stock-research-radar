"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

const navigation = [
  { href: "/", label: "Overview" },
  { href: "/screener", label: "Screener" },
  { href: "/watchlist", label: "Watchlist" },
  { href: "/data-coverage", label: "Data coverage" },
];

export function SiteHeader() {
  const pathname = usePathname();
  useEffect(() => {
    try {
      const theme = localStorage.getItem("radar.theme");
      if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
    } catch { /* system theme remains available */ }
  }, []);

  function toggleTheme() {
    const root = document.documentElement;
    const nextTheme = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = nextTheme;
    try { localStorage.setItem("radar.theme", nextTheme); } catch { /* current tab still changes */ }
  }

  return (
    <header className="radar-topbar sticky top-0 z-40">
      <div className="wrap radar-topbar-inner flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
        <Link href="/" className="radar-brand">
          <span aria-hidden="true" className="radar-brand-mark">R</span>
          <span>Stock Research Radar</span>
        </Link>
        <nav aria-label="Main navigation" className="radar-topnav">
          {navigation.map(({ href, label }) => (
            <Link key={href} href={href} className="radar-nav-link" aria-current={pathname === href ? "page" : undefined}>
              {label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <form action="/screener" className="hidden items-center gap-2 sm:flex" role="search" aria-label="Search research names">
            <label htmlFor="global-search" className="sr-only">Find a symbol or company</label>
            <input className="control w-36 text-xs" id="global-search" name="q" placeholder="Search symbol..." maxLength={80} />
          </form>
          <button className="control grid size-9 place-items-center p-0 text-sm" type="button" onClick={toggleTheme} aria-label="Toggle light or dark theme" title="Toggle theme">
            ◐
          </button>
        </div>
        <form action="/screener" className="flex w-full gap-2 sm:hidden" role="search" aria-label="Search research names">
          <label htmlFor="global-search-mobile" className="sr-only">Find a symbol or company</label>
          <input className="control min-w-0 flex-1 text-xs" id="global-search-mobile" name="q" placeholder="Search symbol or company..." maxLength={80} />
          <button type="submit" className="action text-xs">Search</button>
        </form>
      </div>
    </header>
  );
}

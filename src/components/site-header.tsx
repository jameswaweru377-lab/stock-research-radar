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
    const nextTheme = getComputedStyle(root).colorScheme === "dark" ? "light" : "dark";
    root.dataset.theme = nextTheme;
    try { localStorage.setItem("radar.theme", nextTheme); } catch { /* current tab still changes */ }
  }

  return (
    <header className="border-b border-[var(--line)] bg-[var(--panel)]">
      <div className="wrap flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
        <Link href="/" className="flex items-center gap-2 font-bold">
          <span aria-hidden="true" className="grid size-8 place-items-center rounded-lg bg-[#254d8f] text-white">◎</span>
          Stock Research Radar
        </Link>
        <button className="control text-sm" type="button" onClick={toggleTheme}>Switch theme</button>
        <nav aria-label="Main navigation" className="order-last flex w-full flex-wrap gap-1 text-sm lg:order-none lg:w-auto">
          {navigation.map(({ href, label }) => (
            <Link key={href} href={href} className="radar-nav-link" aria-current={pathname === href ? "page" : undefined}>
              {label}
            </Link>
          ))}
        </nav>
        <form action="/screener" className="flex w-full gap-2 sm:w-auto" role="search" aria-label="Search research names">
          <label htmlFor="global-search" className="sr-only">Find a symbol or company</label>
          <input className="control min-w-0 flex-1 sm:w-44" id="global-search" name="q" placeholder="Find a symbol" maxLength={80} />
          <button type="submit" className="control text-sm">Search</button>
        </form>
      </div>
    </header>
  );
}

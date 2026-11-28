"use client";

import Link from "next/link";
import { useEffect } from "react";

export function SiteHeader() {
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
      <div className="wrap flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
        <Link href="/" className="flex items-center gap-2 font-bold">
          <span aria-hidden="true" className="grid size-8 place-items-center rounded-lg bg-[#14785f] text-white">◎</span>
          Stock Research Radar
        </Link>
        <button className="control text-sm" type="button" onClick={toggleTheme}>Switch theme</button>
        <nav aria-label="Main navigation" className="flex w-full flex-wrap gap-x-5 gap-y-1 text-sm sm:w-auto">
          <Link href="/" className="py-2 hover:underline">Overview</Link>
          <Link href="/screener" className="py-2 hover:underline">Screener</Link>
          <Link href="/watchlist" className="py-2 hover:underline">Watchlist</Link>
          <Link href="/data-coverage" className="py-2 hover:underline">Data coverage</Link>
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

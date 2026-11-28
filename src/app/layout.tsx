import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Stock Research Radar", template: "%s | Stock Research Radar" },
  description: "A US equity research workspace with transparent data coverage.",
};

const railLinks = [
  { href: "/", label: "Overview", icon: "⌂" },
  { href: "/screener", label: "Screener", icon: "⌕" },
  { href: "/watchlist", label: "Watchlist", icon: "☆" },
  { href: "/data-coverage", label: "Data coverage", icon: "▤" },
];

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a className="sr-only focus:not-sr-only focus:p-3" href="#content">Skip to content</a>
        <SiteHeader />
        <nav className="radar-rail" aria-label="Quick navigation">
          {railLinks.map(({ href, label, icon }) => (
            <Link key={href} href={href} aria-label={label} title={label}>
              <span aria-hidden="true">{icon}</span>
            </Link>
          ))}
        </nav>
        <main id="content" className="wrap radar-main min-h-[70vh]">{children}</main>
        <footer className="wrap muted border-t border-[var(--line)] py-6 text-xs">
          Stock Research Radar · US equities in USD · Research only. Past performance does not predict future returns.
        </footer>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Stock Research Radar", template: "%s | Stock Research Radar" },
  description: "A US equity research workspace with transparent data coverage.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a className="sr-only focus:not-sr-only focus:p-3" href="#content">Skip to content</a>
        <SiteHeader />
        <main id="content" className="wrap min-h-[70vh] py-8 sm:py-12">{children}</main>
        <footer className="wrap muted border-t border-[var(--line)] py-6 text-sm">
          Stock Research Radar · US equities in USD · Research only. Past performance does not predict future returns.
        </footer>
      </body>
    </html>
  );
}

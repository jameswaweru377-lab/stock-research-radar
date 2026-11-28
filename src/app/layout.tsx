import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { themeBootstrapScript } from "@/components/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Stock Research Radar", template: "%s | Stock Research Radar" },
  description: "A US equity research workspace with transparent data coverage.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrapScript }} />
      </head>
      <body>
        <a className="radar-skip-link" href="#content">Skip to content</a>
        <SiteHeader />
        <main id="content" tabIndex={-1} className="wrap radar-main">{children}</main>
        <footer className="wrap radar-footer">
          <div>
            <p className="radar-footer-brand">Stock Research Radar</p>
            <p className="muted text-xs">US equities in USD · Research only. Past performance does not predict future returns.</p>
          </div>
          <Link href="/data-coverage" className="radar-footer-link">Sources &amp; coverage <span aria-hidden="true">↗</span></Link>
        </footer>
      </body>
    </html>
  );
}

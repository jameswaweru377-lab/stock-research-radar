import { CurrencyProvider } from "@/components/currency";
import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { PwaRegistration } from "@/components/pwa-controls";
import { themeBootstrapScript } from "@/components/theme";
import { WorkspaceFrame } from "@/components/workspace-frame";
import "./globals.css";
import "./research-studio.css";

export const metadata: Metadata = {
  title: { default: "Stock Research Radar", template: "%s | Stock Research Radar" },
  description: "A US equity research workspace with transparent data coverage.",
  manifest: "/manifest.webmanifest",
  icons: { icon: [{ url: "/radar-192.png", sizes: "192x192", type: "image/png" }, { url: "/radar-512.png", sizes: "512x512", type: "image/png" }], apple: "/radar-192.png" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preload" href="/fonts/InterVariable.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <script dangerouslySetInnerHTML={{ __html: themeBootstrapScript }} />
      </head>
      <body>
        <CurrencyProvider>
        <PwaRegistration />
        <a className="radar-skip-link" href="#content">Skip to content</a>
        <SiteHeader />
        <main id="content" tabIndex={-1} className="wrap radar-main"><WorkspaceFrame>{children}</WorkspaceFrame></main>
        <footer className="wrap radar-footer">
          <div>
            <p className="radar-footer-brand">Stock Research Radar</p>
          </div>
          <Link href="/data-coverage" className="radar-footer-link">Sources &amp; coverage <span aria-hidden="true">↗</span></Link>
        </footer>
      </CurrencyProvider>
      </body>
    </html>
  );
}

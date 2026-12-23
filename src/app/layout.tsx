import { privateEnabled } from "@/lib/private-session";
import { CurrencyProvider } from "@/components/currency";
import type { Metadata } from "next";
import { WatchlistChooser } from "@/components/watchlist-chooser";
import { SiteShell } from "@/components/site-shell";
import { DragScroll } from "@/components/drag-scroll";
import { PwaRegistration } from "@/components/pwa-controls";
import { themeBootstrapScript } from "@/components/theme";
import "./globals.css";
import "./design.css";
import "./stock-pages.css";
import "./desk-pages.css";
import "./chart-tall.css";

export const metadata: Metadata = {
  title: { default: "Stock Research Radar", template: "%s | Stock Research Radar" },
  description: "A US equity research workspace with transparent data coverage.",
  manifest: "/manifest.webmanifest",
  icons: { icon: [{ url: "/radar-192.png", sizes: "192x192", type: "image/png" }, { url: "/radar-512.png", sizes: "512x512", type: "image/png" }], apple: "/radar-192.png" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <link rel="preload" href="/fonts/SchibstedGrotesk.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <script dangerouslySetInnerHTML={{ __html: themeBootstrapScript }} />
      </head>
      <body>
        <CurrencyProvider>
        <PwaRegistration />
        <DragScroll />
        <SiteShell privatePortfolio={privateEnabled()}>{children}</SiteShell>
        <WatchlistChooser/>
      </CurrencyProvider>
      </body>
    </html>
  );
}

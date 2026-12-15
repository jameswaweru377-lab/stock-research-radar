import { CurrencyProvider } from "@/components/currency";
import type { Metadata } from "next";
import { SiteShell } from "@/components/site-shell";
import { PwaRegistration } from "@/components/pwa-controls";
import { themeBootstrapScript } from "@/components/theme";
import "./globals.css";
import "./research-studio.css";
import "./trading-terminal.css";
import "./market-design-tokens.css";
import "./reference-dashboard.css";
import "./chart-reference.css";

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
        <link rel="preload" href="/fonts/InterVariable.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <script dangerouslySetInnerHTML={{ __html: themeBootstrapScript }} />
      </head>
      <body>
        <CurrencyProvider>
        <PwaRegistration />
        <SiteShell>{children}</SiteShell>
      </CurrencyProvider>
      </body>
    </html>
  );
}

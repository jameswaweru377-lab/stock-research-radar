import type { NextConfig } from "next";

if (process.argv.includes("build")) {
  console.info("[radar build] NEXT_PUBLIC_BRANDFETCH_CLIENT_ID " +
    (process.env.NEXT_PUBLIC_BRANDFETCH_CLIENT_ID?.trim() ? "present" : "missing"));
}

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
};

export default config;

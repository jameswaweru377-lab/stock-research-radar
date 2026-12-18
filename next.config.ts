import type { NextConfig } from "next";
import {securityHeaders} from "./src/lib/security-headers";

if (process.argv.includes("build")) {
  console.info("[radar build] NEXT_PUBLIC_BRANDFETCH_CLIENT_ID " +
    (process.env.NEXT_PUBLIC_BRANDFETCH_CLIENT_ID?.trim() ? "present" : "missing"));
}

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  async headers(){return [{source:"/:path*",headers:securityHeaders}];},
};

export default config;

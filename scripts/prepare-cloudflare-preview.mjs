// Production uses Wrangler's existing automatic configuration. Branch builds
// package an isolated preview with static assets and no production bindings.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const { WORKERS_CI, WORKERS_CI_BRANCH } = process.env;
if (WORKERS_CI === "1" && WORKERS_CI_BRANCH && WORKERS_CI_BRANCH !== "main") {
  execFileSync("npm", ["install", "--no-save", "--package-lock=false",
    "@opennextjs/cloudflare@1.20.20", "wrangler@4.171.0"], { stdio: "inherit" });

  const config = {
    name: "stock-research-radar",
    main: ".open-next/worker.js",
    compatibility_date: "2026-12-01",
    compatibility_flags: ["nodejs_compat", "global_fetch_strictly_public"],
    assets: { directory: ".open-next/assets", binding: "ASSETS" },
    previews: {},
  };
  writeFileSync("wrangler.jsonc", JSON.stringify(config, null, 2) + "\n");
  writeFileSync("open-next.config.ts",
    'import { defineCloudflareConfig } from "@opennextjs/cloudflare";\nexport default defineCloudflareConfig();\n');
  execFileSync("npx", ["opennextjs-cloudflare", "build"], {
    stdio: "inherit",
    env: { ...process.env, WORKERS_CI_BRANCH: "" },
  });
}

// Production keeps the existing Wrangler autoconfiguration. Branch previews
// need the same OpenNext adapter plus an explicit, isolated preview block.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const { WORKERS_CI, WORKERS_CI_BRANCH } = process.env;
if (WORKERS_CI === "1" && WORKERS_CI_BRANCH && WORKERS_CI_BRANCH !== "main") {
  const run = (...args) => execFileSync("npx", args, { stdio: "inherit" });
  run("--yes", "wrangler@4.171.0", "setup", "--yes");

  const configPath = "wrangler.jsonc";
  const config = readFileSync(configPath, "utf8");
  if (!/^\s*\{/.test(config)) throw new Error("Wrangler did not generate a JSON configuration");
  if (!/^\s*"previews"\s*:/m.test(config)) {
    writeFileSync(configPath, config.replace("{", '{\n  "previews": {},'));
  }

  run("opennextjs-cloudflare", "build", "--skipNextBuild");
}

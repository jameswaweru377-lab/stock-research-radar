import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

// Preview uploads do not accept triggers. Keep the schedule for the production
// branch and local deployments.
const buildBranch = process.env.WORKERS_CI_BRANCH;
const previewBuild = Boolean(buildBranch && buildBranch !== "cloudflare-migration");

export default defineConfig({
  worker: defineWorker({
    name: "stock-research-radar",
    entrypoint: "./worker/index.ts",
    compatibilityDate: "2026-11-29",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: true,
    },
    ...(!previewBuild && { triggers: [triggers.scheduled({ schedule: "*/15 * * * *" })] }),
    env: {
      ASSETS: bindings.assets(),
      RADAR_EDGE_LOGIN_ENABLED: bindings.text("true"),
      RADAR_WORKFLOW_ENABLED: bindings.text("true"),
      RADAR_PRIVATE_SITE_ENABLED: bindings.text("true"),
      RADAR_LUNA_ENABLED: bindings.text("true"),
      RADAR_STUDIO_REPORT_ENABLED: bindings.text("true"),
    },
  }),
});

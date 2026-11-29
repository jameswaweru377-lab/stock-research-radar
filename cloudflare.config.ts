import { bindings, defineConfig, defineWorker } from "cf/config";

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
    env: {
      ASSETS: bindings.assets(),
      RADAR_PRIVATE_SITE_ENABLED: bindings.text("true"),
      RADAR_LUNA_ENABLED: bindings.text("true"),
      RADAR_STUDIO_REPORT_ENABLED: bindings.text("true"),
    },
  }),
});

// Preserve the generated OpenNext fetch handler and named exports (including DO classes).
import openNext from "../../.open-next/worker.js";
import {runScheduled} from "./scheduled.mjs";
export * from "../../.open-next/worker.js";
export default {
  ...openNext,
  async scheduled(controller,env) {
    return runScheduled(controller,env);
  },
};

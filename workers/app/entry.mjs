// Preserve the generated OpenNext fetch handler and named exports (including DO classes).
import openNext from "../../.open-next/worker.js";
import {runAlerts} from "../../src/lib/alerts/cron.ts";
import {runScheduled,dailyScoreCapture,dailyForwardTest,dailyForwardMovers} from "./scheduled.mjs";
export * from "../../.open-next/worker.js";
export default {
  ...openNext,
  async scheduled(controller,env) {
    return Promise.all([runScheduled(controller,env),dailyScoreCapture(controller,env),dailyForwardTest(controller,env),dailyForwardMovers(controller,env),controller.cron==="*/15 * * * *"?runAlerts(new Date(controller.scheduledTime),env,env.MARKET_LISTINGS):null]);
  },
};

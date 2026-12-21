// Preserve the generated OpenNext fetch handler and named exports (including DO classes).
import openNext from "../../.open-next/worker.js";
import {runAlerts} from "../../src/lib/alerts/cron.ts";
import {runScheduled,dailyScoreCapture,dailyForwardTest,dailyForwardMovers,withBeat} from "./scheduled.mjs";
import {handleBackup} from "./backup.mjs";
import {runWithNewsUsage} from "../../src/lib/studio/news-usage-worker.ts";
export * from "../../.open-next/worker.js";
const worker = {
  ...openNext,
  async fetch(request,env,ctx) {
    return runWithNewsUsage(env,ctx,async()=>await handleBackup(request,env) ?? openNext.fetch(request,env,ctx));
  },
  async scheduled(controller,env,ctx) {
    return runWithNewsUsage(env,ctx,async()=>{
    // allSettled: one failing job must not end the run and cancel the others still in flight.
    const results=await Promise.allSettled([withBeat(env,"screen",()=>runScheduled(controller,env)),withBeat(env,"scores",()=>dailyScoreCapture(controller,env)),withBeat(env,"paper",()=>dailyForwardTest(controller,env)),withBeat(env,"movers",()=>dailyForwardMovers(controller,env)),controller.cron==="*/15 * * * *"?withBeat(env,"alerts",()=>runAlerts(new Date(controller.scheduledTime),env,env.MARKET_LISTINGS)):null]);
    const failed=results.find(r=>r.status==="rejected");
    if(failed)throw failed.reason;
    return results.map(r=>r.value);
    });
  },
};
export default worker;

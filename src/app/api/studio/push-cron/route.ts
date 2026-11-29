import {cronAuthorized,readStoredReport} from "@/lib/studio/daily-report-server";
import {runPushCron} from "@/lib/studio/push-cron";
import {pushConfiguration,sendDailyReportPush} from "@/lib/studio/web-push-server";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=240;
export async function GET(request:Request){
 const headers={"Cache-Control":"no-store"};
 if(!cronAuthorized(request.headers.get("authorization")))return Response.json({status:"unauthorized"},{status:401,headers});
 const result=await runPushCron({enabled:pushConfiguration()!==null,read:readStoredReport,send:sendDailyReportPush});
 return Response.json(result,{status:result.status==="unavailable"?503:200,headers});
}

import type {WorkflowCommand} from "./research-workflow";
import {dailyReportConfig,readStoredReport,runDailyReportCron} from "./daily-report-server";
const result=(data:object,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
/** Approved, bounded existing processing functions. Never executes user-supplied code, URLs or queries. */
export async function runWorkflowJob(command:WorkflowCommand):Promise<Response>{
 try{
  switch(command.job){
   case "discovery":{
    const {getDailyMarketDiscovery}=await import("./market-discovery");
    const r=await getDailyMarketDiscovery(),{sampled,aligned,unavailable}=r.coverage;
    return result({status:r.status,sampleDate:r.sampleDate,sampled,aligned,unavailable},r.status==="unavailable"?503:200);
   }
   case "issuer":{
    const {runDailyIssuerScreen}=await import("./market-wide-research.server");
    const r=await runDailyIssuerScreen(command.issuerBatch);
    return result(r,r.status==="unavailable"?503:200);
   }
   case "report":{
    const config=dailyReportConfig();
    if(!config||config.token===process.env.CRON_SECRET)return result({status:"unavailable",reason:"Daily report storage not configured."},503);
    const [{getStudioSnapshot},{captureScoreArchive},{writeScoreDay}]=await Promise.all([import("./snapshot"),import("./score-validation"),import("./score-archive-server")]);
    const r=await runDailyReportCron({getSnapshot:getStudioSnapshot,read:()=>readStoredReport(config),write:(report,snapshot)=>writeScoreDay(report,captureScoreArchive(snapshot,new Date(),"durable-v2.2"),config)});
    return result(r,r.status==="unavailable"?503:200);
   }
   case "push":{
    const [{runPushCron},{pushConfiguration,sendDailyReportPush}]=await Promise.all([import("./push-cron"),import("./web-push-server")]);
    const r=await runPushCron({enabled:pushConfiguration()!==null,read:readStoredReport,send:sendDailyReportPush});
    return result(r,r.status==="unavailable"?503:200);
   }
   case "luna":{
    const [{contributeLuna},{getResearchNews},{getStudioSnapshot}]=await Promise.all([import("./luna-server"),import("./daily-research.server"),import("./snapshot")]);
    const r=await contributeLuna(getResearchNews,command.lunaFocus==="evidence-only"?"verification":"automatic",getStudioSnapshot,command.lunaTop);
    return result({status:r.status,dayUsed:r.dayUsed,monthUsed:r.monthUsed},r.status==="unavailable"?503:200);
   }
  }
 }catch{return result({status:"unavailable"},503);}
}

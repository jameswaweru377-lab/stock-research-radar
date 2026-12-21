import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {routes,summarizePages} from "./production-health.mjs";

/** Read the existing JSONL artifact, not a live endpoint. Refuse partial or mismatched page samples. */
export function parseHealthReport(source){
 const pages=[],seen=new Set();let probe=null,warmupMs=null;
 for(const line of source.split(/\r?\n/)){
  if(!line.trim().startsWith("{"))continue;
  const row=JSON.parse(line);
  if(row.warmup===true&&row.path==="/"&&Number.isFinite(row.ms)&&row.ms>=0){warmupMs=row.ms;continue;}
  if(!Number.isFinite(row.ms)||row.ms<0||typeof row.ok!=="boolean")continue;
  if(row.path==="/api/health/market"){if(probe)throw Error("Duplicate market probe");probe={ms:row.ms,ok:row.ok};continue;}
  if(!routes.includes(row.path)||![1,2,3].includes(row.pass))throw Error("Unexpected page sample");
  const key=row.pass+":"+row.path;if(seen.has(key))throw Error("Duplicate page sample");seen.add(key);
  pages.push({path:row.path,pass:row.pass,ms:row.ms,ok:row.ok});
 }
 if(pages.length!==routes.length*3||!probe)throw Error("Incomplete production health report");
 return {pages,probe,warmupMs};
}
const reduction=(before,after)=>before>0&&after!==null?Math.round((1-after/before)*1000)/10:null;
function compareStats(before,after){
 return {before,after,reductionPercent:{average:reduction(before.averageMs,after.averageMs),p50:reduction(before.p50Ms,after.p50Ms),p95:reduction(before.p95Ms,after.p95Ms)}};
}
export function compareHealthReports(baselines,candidate){
 if(!baselines.length)throw Error("At least one baseline required");
 const before=baselines.flatMap(report=>report.pages),after=candidate.pages;
 return {
  baselineRuns:baselines.length,
  pages:compareStats(summarizePages(before),summarizePages(after)),
  routes:routes.map(path=>({path,...compareStats(summarizePages(before.filter(row=>row.path===path)),summarizePages(after.filter(row=>row.path===path)))})),
  marketProbe:{beforeMs:baselines.map(r=>r.probe.ms),afterMs:candidate.probe.ms,beforeFailures:baselines.filter(r=>!r.probe.ok).length,afterOk:candidate.probe.ok},
  warmup:{beforeMs:baselines.map(r=>r.warmupMs),afterMs:candidate.warmupMs},
 };
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const files=process.argv.slice(2);
 if(files.length<2){console.error("Usage: node scripts/compare-production-health.mjs baseline.jsonl [baseline2.jsonl ...] candidate.jsonl");process.exitCode=1;}
 else{
  try{const reports=files.map(file=>parseHealthReport(readFileSync(file,"utf8")));console.log(JSON.stringify(compareHealthReports(reports.slice(0,-1),reports.at(-1)),null,2));}
  catch(error){console.error(error instanceof Error?error.message:"Health comparison failed");process.exitCode=1;}
 }
}

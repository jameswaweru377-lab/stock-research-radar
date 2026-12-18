import {execFileSync} from "node:child_process";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {lastCompletedSipSession} from "../src/lib/studio/market-session.ts";
const origin="https://radar-market-listings.jameswaweru377.workers.dev";
const bucket="radar-market-listings";
const required=["CLOUDFLARE_API_TOKEN","CLOUDFLARE_ACCOUNT_ID","ALPACA_API_KEY","ALPACA_API_SECRET","MARKET_LISTINGS_REFRESH_TOKEN","MARKET_LISTINGS_HEALTH_TOKEN","RADAR_HEALTH_TOKEN"];
const secNames=["RADAR_SEC_LIMIT_TOKEN","SEC_USER_AGENT","SUPABASE_URL","SUPABASE_PUBLISHABLE_KEY"];
export const missingSecConfig=(env)=>secNames.filter(name=>!env[name]?.trim());
const config="workers/market-listings/wrangler.toml";
function token(name){const value=process.env[name];if(!value||! /^[A-Za-z0-9_-]{32,200}$/.test(value))throw Error("Missing or invalid "+name);return value;}
function preflight(){for(const name of required)if(!process.env[name])throw Error("Missing GitHub secret: "+name);
 const tokens=["MARKET_LISTINGS_REFRESH_TOKEN","MARKET_LISTINGS_HEALTH_TOKEN","RADAR_HEALTH_TOKEN"].map(token);
 if(new Set(tokens).size!==tokens.length||tokens.includes(process.env.ALPACA_API_SECRET))throw Error("Tokens must be independent");}
// Only report Cloudflare's structured error fields; never dump headers or response bodies.
export function cloudflareFailure(operation,status,body){
 const redact=value=>{
  let out=String(value??"");
  for(const name of [...required,...secNames,"RADAR_STUDIO_REPORT_TOKEN"]){const secret=process.env[name];if(secret)out=out.split(secret).join("[REDACTED]");}
  return out.replace(/Bearer\s+[^\s,;]+/gi,"Bearer [REDACTED]").replace(/[\x00-\x1f\x7f]/g," ").slice(0,500);
 };
 const errors=Array.isArray(body?.errors)?body.errors.slice(0,5).map(error=>{
  const code=Number.isSafeInteger(error?.code)?error.code:"unknown";
  return "code "+code+": "+redact(error?.message??"No message");
 }):[];
 return Error(operation+" HTTP "+status+(errors.length?" | Cloudflare "+errors.join("; "):" | No structured Cloudflare error"));
}
async function cloudflareBody(response){try{return await response.json();}catch{return null;}}
async function prepare(){
 preflight();
 const account=process.env.CLOUDFLARE_ACCOUNT_ID;if(!/^[a-f0-9]{32}$/i.test(account))throw Error("Invalid account ID");
 const url="https://api.cloudflare.com/client/v4/accounts/"+account+"/r2/buckets/"+bucket;
 const options={headers:{Authorization:"Bearer "+process.env.CLOUDFLARE_API_TOKEN},redirect:"error",signal:AbortSignal.timeout(15000)};
 const r=await fetch(url,options);
 if(r.status===404){
  const body=await cloudflareBody(r);if(!body?.errors?.some(error=>error.code===10006))throw cloudflareFailure("R2 bucket lookup (not confirmed missing)",r.status,body);
  const created=await fetch(url.slice(0,url.lastIndexOf("/")),{...options,method:"POST",headers:{...options.headers,"Content-Type":"application/json"},body:JSON.stringify({name:bucket,storageClass:"Standard"})});
  if(!created.ok)throw cloudflareFailure("R2 bucket create",created.status,await cloudflareBody(created));
 }else if(!r.ok)throw cloudflareFailure("R2 bucket lookup",r.status,await cloudflareBody(r));
 const verified=await fetch(url,options);if(!verified.ok)throw cloudflareFailure("R2 bucket verification",verified.status,await cloudflareBody(verified));
 const result=await verified.json();if(result.result?.name!==bucket||result.result?.storage_class!=="Standard")throw Error("Bucket is not verified Standard storage");
 console.log("R2 Standard bucket verified");
}
export function deploymentSecrets(env,warn=console.warn){
 const names=["ALPACA_API_KEY","ALPACA_API_SECRET","MARKET_LISTINGS_REFRESH_TOKEN","MARKET_LISTINGS_HEALTH_TOKEN"];
 const missingSec=missingSecConfig(env);
 const secrets={};for(const name of names){if(!env[name])throw Error("Missing "+name);secrets[name]=env[name];}
 // Explicit false overrides retained secrets from any previous Worker deployment.
 secrets.RADAR_SEC_ASSOCIATIONS_ENABLED=String(!missingSec.length);
 secrets.RADAR_STUDIO_REPORT_ENABLED="false";
 // Momentum profitability uses public SEC frames and needs only a descriptive User-Agent.
 if(env.SEC_USER_AGENT?.trim())secrets.SEC_USER_AGENT=env.SEC_USER_AGENT.trim();
 if(missingSec.length)warn("::warning::SEC associations disabled; missing configuration: "+missingSec.join(", "));
 else{
  for(const name of secNames)secrets[name]=env[name];
  if(env.RADAR_STUDIO_REPORT_TOKEN){secrets.RADAR_STUDIO_REPORT_TOKEN=env.RADAR_STUDIO_REPORT_TOKEN;secrets.RADAR_STUDIO_REPORT_ENABLED="true";}
 }
 return secrets;
}
function deploy(){
 const secrets=deploymentSecrets(process.env);
 const dir=mkdtempSync(join(tmpdir(),"radar-listings-"));
 try{const path=join(dir,"secrets.json");writeFileSync(path,JSON.stringify(secrets),{mode:0o600});execFileSync("npx",["--no-install","wrangler","deploy","--config",config,"--secrets-file",path],{stdio:"inherit"});}
 finally{rmSync(dir,{recursive:true,force:true});}
}
export function verifyPage(data,expected,{search=false}={}){
 if(data?.version!==1||data.session!==expected||!Number.isFinite(Date.parse(data.generatedAt))||!Number.isSafeInteger(data.total)||data.total<10000||data.total>25000||!Number.isSafeInteger(data.covered)||data.covered>data.total||data.covered/data.total<0.4||data.page!==1||!Array.isArray(data.rows)||data.rows.length!==Math.min(30,data.matches)||(!search&&(data.matches!==data.total||data.pages!==Math.ceil(data.total/30)))||!data.rows.some(row=>row.session?.date===expected&&row.session?.close>0)||search&&!data.rows.some(row=>row.symbol==="NVDA"&&row.session?.date===expected))throw Error("Invalid snapshot date, coverage, or page/search rows");
 return {session:data.session,generatedAt:data.generatedAt,total:data.total,covered:data.covered,coveragePercent:100*data.covered/data.total,requests:data.requests,rows:data.rows.length};
}
export function verifyLookup(data,search,expected,{secEnabled=true}={}){
 const row=search?.rows?.find(row=>row.symbol==="NVDA"),found=data?.rows?.[0];
 if(data?.lookupVersion!==2||data.session!==expected||data.generatedAt!==search.generatedAt||!Array.isArray(data.rows)||data.rows.length!==1||found?.symbol!=="NVDA"||!row?.session||found.session?.date!==expected||found.session.close!==row.session.close||found.session.change!==row.session.change||found.session.volume!==row.session.volume||!Array.isArray(data.peers)||data.peers.length>8||data.peers.some(p=>p.symbol==="NVDA"||(data.peerBasis==="industry"?!found.industry?.sic||p.industry?.sic!==found.industry.sic:p.sector!==found.sector))||new Set(data.peers.map(p=>p.symbol)).size!==data.peers.length)throw Error("Snapshot symbol lookup or sector peer verification failed");
 if(secEnabled&&found.cik!=="0001045810")throw Error("NVDA SEC association is missing or incorrect");
 if(!secEnabled&&(found.cik||data.peers.some(peer=>peer.cik)))throw Error("SEC association unexpectedly exposed in disabled mode");
 return {lookupVersion:2,quoteParity:true,secAssociation:secEnabled,peerCount:data.peers.length};
}
/** Look up SEC industry codes for the busiest companies now, then copy them onto today's rows once.
 * The worker keeps filling the rest a few at a time in the background. */
export async function fillIndustries(call,{rounds=10,log=console.log}={}){
 let last=null;
 for(let round=1;round<=rounds;round++){
  const final=round===rounds;
  const r=await call(final);
  const body=await r.json().catch(()=>({status:"unreadable"}));
  if(r.status===409&&body.status==="disabled"){log(JSON.stringify({industries:"skipped, SEC links are off"}));return null;}
  if(!r.ok||body.status!=="ok")throw Error("Industry lookup did not complete");
  last=body;
  if(!final&&body.remaining===0){const done=await call(true);last=await done.json().catch(()=>({status:"unreadable"}));if(!done.ok||last.status!=="ok")throw Error("Industry lookup did not complete");break;}
 }
 log(JSON.stringify({industries:last}));
 return last;
}
async function runIndustries(){
 const refresh=token("MARKET_LISTINGS_REFRESH_TOKEN");
 await fillIndustries(attach=>fetch(origin+"/industries/fill"+(attach?"?attach=1":""),{method:"POST",headers:{Authorization:"Bearer "+refresh},redirect:"error",signal:AbortSignal.timeout(120000)}));
}
/** Rebuild today's momentum list now and print what came out (no secrets printed). */
async function rebuildMomentum(){
 const r=await fetch(origin+"/momentum/rebuild",{method:"POST",headers:{Authorization:"Bearer "+token("MARKET_LISTINGS_REFRESH_TOKEN")},redirect:"error",signal:AbortSignal.timeout(300000)});
 const body=await r.json().catch(()=>({status:"unreadable"}));
 console.log(JSON.stringify({momentum:body}));
 if(!r.ok||body.status!=="built")throw Error("Momentum rebuild did not complete");
}
async function bootstrap(){
 const refresh=token("MARKET_LISTINGS_REFRESH_TOKEN"),health=token("MARKET_LISTINGS_HEALTH_TOKEN");
 const expected=lastCompletedSipSession(new Date());if(!expected)throw Error("Expected session unavailable");
 const call=(path,credential,method="GET",timeout=15000)=>fetch(origin+path,{method,headers:{Authorization:"Bearer "+credential},redirect:"error",signal:AbortSignal.timeout(timeout)});
 const r=await call("/refresh",refresh,"POST",180000);
 if(!r.ok)throw Error("Refresh HTTP "+r.status);
 const result=await r.json();if(!["published","unchanged","reindexed"].includes(result.status)||result.session!==expected)throw Error("Refresh did not publish current completed session");
 console.log(JSON.stringify({refresh:result.status,session:result.session}));
 // A conditional publication is synchronous, but allow a bounded read readiness check.
 for(let attempt=1;attempt<=6;attempt++){
  const page=await call("/listings?page=1",health);
  if(page.status===503&&attempt<6){await new Promise(resolve=>setTimeout(resolve,5000));continue;}
  if(!page.ok)throw Error("Page verification HTTP "+page.status);
  const p=verifyPage(await page.json(),expected);
  const search=await call("/listings?q=NVDA&page=1",health);
  if(!search.ok)throw Error("Search verification HTTP "+search.status+" "+(await search.text().catch(()=>"")).slice(0,200));
  const searchData=await search.json(),s=verifyPage(searchData,expected,{search:true});
  if(p.generatedAt!==s.generatedAt||p.total!==s.total||p.covered!==s.covered)throw Error("Snapshot changed during verification");
  const detail=await call("/listings?peer=NVDA",health);
  if(!detail.ok)throw Error("Symbol lookup verification HTTP "+detail.status);
  const lookup=verifyLookup(await detail.json(),searchData,expected,{secEnabled:missingSecConfig(process.env).length===0});
  console.log(JSON.stringify({status:"verified",...p,searchRows:s.rows,...lookup}));return;
 }
 throw Error("Snapshot never became ready");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{if(process.argv.includes("--momentum"))await rebuildMomentum();else if(process.argv.includes("--industries"))await runIndustries();else if(process.argv.includes("--prepare"))await prepare();else if(process.argv.includes("--deploy"))deploy();else await bootstrap();}
 catch(error){console.error(error.message);process.exitCode=1;}
}

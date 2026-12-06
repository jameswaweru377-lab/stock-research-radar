import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {createHash} from "node:crypto";
import {Worker,isMainThread,parentPort,workerData} from "node:worker_threads";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
const months=Array.from({length:24},(_,i)=>new Date(Date.UTC(2022,i,1)).toISOString().slice(0,7));
const digest=x=>createHash("sha256").update(x).digest("hex");
async function fileSignature(root,symbol){let stats=[];for(let m of months){let p=path.join(root,"bars-v2",symbol,m+".json.gz");try{let s=await fs.stat(p);stats.push([m,s.size,s.mtimeMs])}catch(e){if(e.code!=="ENOENT")throw e;stats.push([m,null])}}return stats}
async function codeSignature(url){let files=[new URL(url),new URL("./research-symbol-pool.mjs",url),new URL("./research-cache-reader.mjs",url),new URL("./research-split-actions.json",url),new URL("./research-trading-calendar.json",url),new URL("./sip-four-year-pit-manifest.json",url),new URL("./four-year-validation.mjs",url)];for(let f of ["chart-analysis","chart-tools","technical-indicators","technical-signals","technical-episodes","momentum-engine","momentum-input","momentum-baseline"])files.push(new URL("../src/lib/market/"+f+".ts",url));let hash=createHash("sha256");for(let f of files)hash.update(await fs.readFile(f));return hash.digest("hex")}
function duration(ms){if(!Number.isFinite(ms))return "estimating";let s=Math.max(0,Math.round(ms/1000));return [Math.floor(s/3600),Math.floor(s%3600/60),s%60].map(x=>String(x).padStart(2,"0")).join(":")}
async function atomic(file,value){let tmp=file+".tmp-"+process.pid+"-"+Date.now();await fs.writeFile(tmp,JSON.stringify(value));await fs.rename(tmp,file)}
export async function runSymbolPool(url,root,symbols,processSymbol,{benchmark=false,onProgress}={}){
 if(!isMainThread){let busy=false;parentPort.on("message",async ({symbol})=>{if(busy)throw Error("Worker received overlapping tasks");busy=true;try{let result=await processSymbol(workerData.root,symbol);parentPort.postMessage({symbol,result})}catch(e){parentPort.postMessage({symbol,error:e.stack??String(e)})}finally{busy=false}});return null}
 assert(root&&symbols.length&&new Set(symbols).size===symbols.length);root=path.resolve(root);
 let script=path.basename(fileURLToPath(url),".mjs"),dir=path.join(root,"runs",script);await fs.mkdir(dir,{recursive:true});
 let code=await codeSignature(url),spy=benchmark?await fileSignature(root,"SPY"):null,signatures=new Map(),results=new Map(),pending=[];
 for(let symbol of symbols){assert(/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol));let signature=digest(JSON.stringify([code,await fileSignature(root,symbol),spy])),file=path.join(dir,symbol+".json");signatures.set(symbol,signature);try{let x=JSON.parse(await fs.readFile(file,"utf8"));if(x.version===1&&x.symbol===symbol&&x.signature===signature&&x.complete===true&&x.result!=null){results.set(symbol,x.result);continue}}catch{}pending.push(symbol)}
 let resumed=results.size,total=symbols.length,started=Date.now(),done=0,workers=Math.min(pending.length,Math.max(1,os.availableParallelism()-1));
 console.log(JSON.stringify({script,total,resumed,pending:pending.length,workers,checkpointDirectory:dir}));
 let cursor=0,active=new Set(),failure=null;
 const notify=()=>onProgress?.({total,resumed,done:results.size,results,active:[...active].map(w=>w.currentSymbol).filter(Boolean)});
 notify();
 if(!pending.length)return symbols.map(symbol=>results.get(symbol));
 function progress(symbol){let elapsed=Date.now()-started,rate=done/Math.max(elapsed,1);console.log(JSON.stringify({script,symbol,done:results.size,total,elapsed:duration(elapsed),eta:duration(rate?(total-results.size)/rate:Infinity)}))}
 try{await new Promise((resolve,reject)=>{
  function fail(e){if(failure)return;failure=e;reject(e)}
  function assign(w){if(failure)return;if(cursor>=pending.length)return;let symbol=pending[cursor++];w.currentSymbol=symbol;notify();w.postMessage({symbol})}
  for(let i=0;i<workers;i++){
   let w=new Worker(new URL(url),{workerData:{root},argv:[]});active.add(w);
   w.on("error",fail);w.on("exit",code=>{if(!failure&&results.size<total)fail(Error("Worker exited before checkpoint: "+code))});
   w.on("message",async msg=>{try{assert(msg.symbol===w.currentSymbol,"Unexpected worker result");if(msg.error)throw Error(msg.error);let symbol=msg.symbol;await atomic(path.join(dir,symbol+".json"),{version:1,symbol,signature:signatures.get(symbol),complete:true,result:msg.result});results.set(symbol,msg.result);w.currentSymbol=null;done++;progress(symbol);notify();if(results.size===total)resolve();else assign(w)}catch(e){fail(e)}});
   assign(w)
  }
 })}finally{await Promise.all([...active].map(w=>w.terminate()))}
 return symbols.map(symbol=>results.get(symbol));
}
export const workerRoot=()=>isMainThread?process.argv[2]:workerData.root;
export {isMainThread};

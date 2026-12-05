/** Count research gate rejection reasons without changing candidate thresholds or emitting entries. */
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,readdirSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
if(!process.argv[2])throw Error("Supply normalized licensed history directory");
const root=fileURLToPath(new URL("../",import.meta.url)),tmp=mkdtempSync(join(tmpdir(),"quality-gates-"));
try{
 execFileSync(process.execPath,[join(root,"node_modules/typescript/bin/tsc"),"--target","es2022","--module","commonjs","--moduleResolution","node","--skipLibCheck","--strict","--rootDir",join(root,"src/lib"),"--outDir",tmp,join(root,"src/lib/market/technical-quality.ts"),join(root,"src/lib/market/momentum-scan-slot.ts")],{cwd:root,stdio:["ignore","inherit","inherit"]});
 const require=createRequire(import.meta.url),{assessQuality}=require(join(tmp,"market/technical-quality.js")),{regularSessionBounds}=require(join(tmp,"market/momentum-scan-slot.js"));
 const groups=[];
 for(const dir of process.argv.slice(2)){
  const files=readdirSync(dir).filter(f=>/^\d{4}-\d{2}-\d{2}-[A-Z][A-Z0-9.-]*\.json$/.test(f)).sort(),dates=[...new Set(files.map(f=>f.slice(0,10)))],holdout=dates.slice(Math.ceil(dates.length*.6));
  const reasons={},profiles={},regimes={};let observations=0,eligible=0,missingOpen=0,shortHistory=0;
  for(const f of files.filter(f=>holdout.includes(f.slice(0,10)))){
   const bars=JSON.parse(readFileSync(join(dir,f),"utf8")),bounds=regularSessionBounds(f.slice(0,10));if(!bounds||!bars.length||Date.parse(bars[0].timestamp)!==bounds.start){missingOpen++;continue;}if(bars.length<60){shortHistory++;continue;}
   for(let i=59;i<bars.length;i++){const x=assessQuality(bars.slice(0,i+1),20);observations++;profiles[x.profile]=(profiles[x.profile]??0)+1;regimes[x.regime]=(regimes[x.regime]??0)+1;if(x.stop!==null&&!x.reasons.length)eligible++;for(const r of x.reasons)reasons[r]=(reasons[r]??0)+1;}
  }
  groups.push({holdout,observations,eligibleSnapshots:eligible,missingOpenSessions:missingOpen,shortHistorySessions:shortHistory,reasons,profiles,regimes});
 }
 console.log(JSON.stringify({version:"quality-v3-research",description:"Counts of overlapping closed-minute snapshots, not independent trades; a snapshot may have several rejection reasons.",groups},null,2));
}finally{rmSync(tmp,{recursive:true,force:true});}

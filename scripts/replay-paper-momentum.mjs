/** Run offline from an explicitly supplied, normalized, licensed historical JSON file.
 * Usage: node scripts/replay-paper-momentum.mjs /path/to/replay.json
 * Never pulls data, creates brokerage orders, or writes personal data to the repository.
 */
import {execFileSync} from "node:child_process";
import {mkdtempSync, readFileSync, rmSync, statSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";

const input=process.argv[2];
if(!input||process.argv.length!==3){console.error("Usage: node scripts/replay-paper-momentum.mjs <normalized-replay.json>");process.exit(1);}
const root=fileURLToPath(new URL("../",import.meta.url));
const file=resolve(input);
if(!statSync(file).isFile()||statSync(file).size>32*1024*1024)throw new Error("Provide a bounded replay JSON file (maximum 32 MiB).");
const config=JSON.parse(readFileSync(file,"utf8"));
const temporary=mkdtempSync(join(tmpdir(),"radar-paper-replay-"));
try {
  execFileSync(process.execPath,[join(root,"node_modules/typescript/bin/tsc"),"--target","es2022","--module","commonjs","--moduleResolution","node",
    "--skipLibCheck","--strict","--outDir",temporary,join(root,"src/lib/market/momentum-paper-replay.ts")],{cwd:root,stdio:["ignore","inherit","inherit"]});
  const require=createRequire(import.meta.url);
  const {replayPaperMomentum}=require(join(temporary,"momentum-paper-replay.js"));
  console.log(JSON.stringify(replayPaperMomentum(config),null,2));
}finally{rmSync(temporary,{recursive:true,force:true});}

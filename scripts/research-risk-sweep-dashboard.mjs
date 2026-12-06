// Read-only local page for the risk-variant sweep. Listens on 127.0.0.1 only.
// Usage: node scripts/research-risk-sweep-dashboard.mjs <cacheRoot>   then open http://localhost:8788
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";

assert(process.argv.length === 3, "Usage: node scripts/research-risk-sweep-dashboard.mjs <cacheRoot>");
const file = path.join(path.resolve(process.argv[2]), "risk-variant-sweep", "progress.json"), port = 8788;
async function state() {
  try { let x = JSON.parse(await fs.readFile(file, "utf8")); return {...x, stale: x.phase !== "complete" && Date.now() - x.updatedAt > 60000}; }
  catch (e) { if (e.code === "ENOENT") return {phase: "waiting"}; return {phase: "unreadable", error: e.message}; }
}
const html = String.raw`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Risk warning sweep</title><style>
:root{color-scheme:dark}body{margin:0;background:#090c11;color:#e9edf4;font:14px system-ui,Segoe UI,sans-serif;font-variant-numeric:tabular-nums}main{max-width:1100px;margin:auto;padding:24px}
h1{font-size:22px;margin:0 0 6px}p{color:#8d9aab;margin:0 0 14px}.bar{height:10px;background:#26303c;border-radius:5px;overflow:hidden;margin:6px 0 16px}.bar i{display:block;height:100%;background:#63a8ff}
table{width:100%;border-collapse:collapse;background:#10151d;border:1px solid #26303c;border-radius:8px}th,td{padding:7px 10px;border-bottom:1px solid #26303c;text-align:left}th{color:#8d9aab;font-weight:600;font-size:12px}
.pass{color:#3ddca2;font-weight:700}.no{color:#8d9aab}.base{color:#efbc68}</style></head><body><main>
<h1>Risk warning sweep (2022–2023 practice years)</h1><p id="status">Loading…</p>
<div>Stocks read: <b id="s"></b></div><div class="bar"><i id="sb"></i></div>
<div>Variants scored: <b id="v"></b></div><div class="bar"><i id="vb"></i></div>
<p>"Passed" means the warning was followed by a weaker price or a deeper dip, after the strict correction for testing 192 things at once. "Baseline" marks the version the website uses today. A pass here is only a practice result: it still needs the sealed 2024–2025 check.</p>
<table><thead><tr><th>Variant</th><th>Passed at (minutes)</th><th>Fires on % of minutes</th><th>Extra dip at 15 min</th><th>Return gap at 15 min</th></tr></thead><tbody id="t"></tbody></table>
<script>
const pct=x=>x==null?"–":(x>0?"+":"")+x.toFixed(3)+"%";
async function tick(){try{const x=await (await fetch("/state",{cache:"no-store"})).json();
document.getElementById("status").textContent=x.phase==="waiting"?"Not started yet.":x.phase+(x.stale?" — no update for over a minute (stopped?)":"")+(x.elapsedSeconds!=null?" · running "+Math.round(x.elapsedSeconds/60)+" min":"");
const s=x.stocksDone??0,st=x.stocksTotal??0,v=x.variantsDone??0,vt=x.variantsTotal??24;
document.getElementById("s").textContent=s+" / "+st;document.getElementById("sb").style.width=(st?100*s/st:0)+"%";
document.getElementById("v").textContent=v+" / "+vt;document.getElementById("vb").style.width=(100*v/vt)+"%";
document.getElementById("t").innerHTML=(x.ranking??[]).map(r=>"<tr><td>"+r.id+(r.frozenBaseline?' <span class="base">baseline</span>':"")+"</td><td class=\""+(r.passed.length?"pass":"no")+"\">"+(r.passed.length?r.passed.join(", "):"no")+"</td><td>"+(r.fireRatePct15==null?"–":r.fireRatePct15.toFixed(2)+"%")+"</td><td>"+pct(r.extraDipPct15)+"</td><td>"+pct(r.returnGapPct15)+"</td></tr>").join("");
}catch(e){document.getElementById("status").textContent="Dashboard cannot reach its server."}}
tick();setInterval(tick,5000);
</script></main></body></html>`;
http.createServer(async (req, res) => {
  if (req.url === "/state") { res.writeHead(200, {"content-type": "application/json", "cache-control": "no-store"}); res.end(JSON.stringify(await state())); return; }
  if (req.url === "/") { res.writeHead(200, {"content-type": "text/html; charset=utf-8"}); res.end(html); return; }
  res.writeHead(404); res.end();
}).listen(port, "127.0.0.1", () => console.log("Open http://localhost:" + port + "  (Ctrl+C to stop)"));

// Checks a packaged history folder (index.json + chunk-NN.json.gz). Usage: node scripts/check-history-package.mjs <dir>
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { join } from "node:path";

export function checkPackage(dir) {
  const errors = [];
  const index = JSON.parse(readFileSync(join(dir, "index.json"), "utf8")).symbols;
  const seen = new Set();
  const chunks = [...new Set(Object.values(index).map((e) => e.chunk))];
  for (const name of chunks) {
    const bars = JSON.parse(gunzipSync(readFileSync(join(dir, name))).toString()).bars;
    for (const [sym, rows] of Object.entries(bars)) {
      if (seen.has(sym)) errors.push(`${sym}: in more than one chunk`);
      seen.add(sym);
      const e = index[sym];
      if (!e || e.chunk !== name) errors.push(`${sym}: index points to the wrong chunk`);
      else if (e.rows !== rows.length || e.first !== rows[0][0] || e.last !== rows.at(-1)[0])
        errors.push(`${sym}: index rows/dates do not match`);
      rows.forEach(([d, o, h, l, c], i) => {
        if (i && d <= rows[i - 1][0]) errors.push(`${sym}: dates not sorted at ${d}`);
        if (![o, h, l, c].every((v) => v > 0) || h < l) errors.push(`${sym}: bad row ${d}`);
      });
    }
  }
  for (const sym of Object.keys(index)) if (!seen.has(sym)) errors.push(`${sym}: in index but in no chunk`);
  return { symbols: seen.size, chunks: chunks.length, errors };
}

if (process.argv[2]) {
  const r = checkPackage(process.argv[2]);
  console.log(JSON.stringify({ ...r, errors: r.errors.slice(0, 20) }));
  process.exit(r.errors.length ? 1 : 0);
}

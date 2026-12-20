// Explicit offline research-only replay. Writes no files and reads no credentials.
import {createReadStream} from "node:fs";
import {readFile} from "node:fs/promises";
import {createInterface} from "node:readline";
import {createSpikeInference} from "../src/lib/research/spike-inference-v2.ts";

import {SPIKE_RULES} from "../src/lib/research/spikes.ts";

const [calendarPath, barsPath, from, to, ...extra] = process.argv.slice(2);
if (!calendarPath || !barsPath || !from || !to || extra.length) {
  console.error("Usage: node --experimental-strip-types scripts/research-spikes-v2.mjs <calendar.json> <bars.jsonl> <from> <to>");
  process.exit(2);
}
const {source: calendarSource, sessions} = JSON.parse(await readFile(calendarPath, "utf8"));
if (typeof calendarSource !== "string" || !calendarSource.trim() || !Array.isArray(sessions)) throw Error("Expected calendar source and sessions");
const study = createSpikeInference(sessions, from, to, SPIKE_RULES);
const lines = createInterface({input: createReadStream(barsPath), crlfDelay: Infinity});
for await (const line of lines) {
  if (!line.trim()) continue;
  const {symbol, bars} = JSON.parse(line);
  if (!Array.isArray(bars)) throw Error("Expected a bar array per symbol");
  study.add(symbol, bars);
}
const report = study.summarize();
if (!report.symbols) throw Error("Expected at least one symbol");
console.log(JSON.stringify({...report, calendarSource}));

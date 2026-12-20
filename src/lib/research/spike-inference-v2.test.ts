import assert from "node:assert/strict";
import { test } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SPIKE_RULES } from "./spikes";
import { createSpikeInference, meanSessionT } from "./spike-inference-v2";

test("no-event sessions change covariance but do not dilute the mean", () => {
  const adjacent = meanSessionT([0.1, 0.3, 0.2, undefined, undefined], 1);
  const separated = meanSessionT([0.1, undefined, 0.3, undefined, 0.2], 1);
  assert.equal(separated.n, 3);
  assert.ok(separated.mean !== null);
  assert.ok(adjacent.t !== null && separated.t !== null);
  assert.ok(Math.abs(separated.mean - 0.2) < 1e-12);
  assert.ok(adjacent.t > separated.t);
  assert.equal(meanSessionT(Array.from({length: 40}, (_, i) => i % 4), 20).lags, 19);
});

test("offline v2 CLI aligns event and control next-open windows, day weights, and sample ends", ({onTestFinished}) => {
  const dates = Array.from({length: 26}, (_, i) => new Date(Date.UTC(2025, 10, i + 1)).toISOString().slice(0, 10));
  const bars = (event: boolean, open = 10, close = 10) => dates.map((d, i) => ({
    t: d + "T05:00:00Z", o: i === 22 ? open : 10, c: i === 21 && event ? 13 : i === 22 ? close : 10, v: i === 22 ? 1 : 1e6,
  }));
  const secondDayEvent = bars(false);
  secondDayEvent[23].c = 13;
  secondDayEvent[24].c = 6.5;
  const directory = mkdtempSync(join(tmpdir(), "spike-v2-test-"));
  onTestFinished(() => rmSync(directory, {recursive: true, force: true}));
  const calendar = join(directory, "sessions.json");
  const history = join(directory, "bars.jsonl");
  writeFileSync(calendar, JSON.stringify({source: "synthetic", sessions: dates}));
  writeFileSync(history, [
    {symbol:"A", bars:bars(true, 20, 22)},
    {symbol:"B", bars:bars(true, 30, 33)},
    {symbol:"C", bars:bars(false, 5, 10)},
    {symbol:"D", bars:bars(false).filter((_, i) => i !== 22)}, // Cannot use the following session as the missing exit.
    {symbol:"E", bars:secondDayEvent},
  ].map(row => JSON.stringify(row)).join("\n"));
  const run = (end: string) => spawnSync(process.execPath, ["scripts/research-spikes-v2.mjs", calendar, history, dates[21], end], {encoding:"utf8"});
  const full = run(dates[24]);
  assert.equal(full.status, 0, full.stderr);
  const report = JSON.parse(full.stdout);
  assert.equal(report.open1Excess.n, 2);
  assert.equal(report.open1Excess.pairedEvents, 3);
  assert.equal(report.r20Excess.purgedEvents, 3);
  assert.equal(report.r20Excess.t, null);
  assert.ok(Math.abs(report.open1Excess.mean - (-0.375)) < 1e-12);
  const boundary = run(dates[23]);
  assert.equal(boundary.status, 0, boundary.stderr);
  assert.equal(JSON.parse(boundary.stdout).open1Excess.purgedEvents, 1);
  assert.ok(Math.abs(JSON.parse(boundary.stdout).open1Excess.mean - (-0.4)) < 1e-12);
});

test("a two-session move across a missing previous bar is not a one-day jump", () => {
  const dates = Array.from({length: 26}, (_, i) => new Date(Date.UTC(2025, 10, i + 1)).toISOString().slice(0,10));
  const bars = dates.map((d,i) => ({
    t: d + "T05:00:00Z", o: 10, h: 13, l: 9, c: i === 22 ? 13 : 10, v: 1e6,
  })).filter((_, i) => i !== 21);
  const study = createSpikeInference(dates, dates[22], dates[25], SPIKE_RULES);
  study.add("A", bars);
  assert.equal(study.summarize().qualifyingEvents, 0);
});

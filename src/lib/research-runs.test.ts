import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { manualBlock, nextRun, runSpecs } from "./research-runs";
import { trackRecord } from "./track-record";

const d = (s: string) => new Date(s);

it("every card has a run entry", () => {
  for (const row of trackRecord) expect(runSpecs[row.name], row.name).toBeDefined();
});

it("each entry matches the cron line in its workflow file", () => {
  for (const [name, s] of Object.entries(runSpecs)) {
    if (!s.workflow) continue;
    const cron = /cron:\s*"([^"]+)"/.exec(readFileSync(".github/workflows/" + s.workflow, "utf8"))?.[1];
    const expected = s.every === "weekly" ? `${s.minute} ${s.hour} * * ${s.dow}` : `${s.minute} ${s.hour} ${s.dom} * *`;
    expect(cron, name).toBe(expected);
  }
});

it("works out the next run", () => {
  const weekly = runSpecs["Small-stock jumps"], monthly = runSpecs["Sell after bad results"];
  expect(nextRun(weekly, d("2026-12-19T12:00:00Z"))?.toISOString()).toBe("2026-12-20T01:17:00.000Z");
  expect(nextRun(weekly, d("2026-12-20T02:00:00Z"))?.toISOString()).toBe("2026-12-27T01:17:00.000Z");
  expect(nextRun(monthly, d("2026-12-19T12:00:00Z"))?.toISOString()).toBe("2027-01-05T07:17:00.000Z");
  expect(nextRun(runSpecs["Insider cluster buys"], d("2026-12-19T12:00:00Z"))?.toISOString()).toBe("2027-01-07T01:17:00.000Z");
  expect(nextRun({ workflow: null, every: null, hour: 0, minute: 0 }, d("2026-12-19T12:00:00Z"))).toBeNull();
});

it("blocks a manual run only when it would repeat the same data", () => {
  const monthly = runSpecs["Ranked list vs SPY, after costs"], weekly = runSpecs["Chart BUY / SELL marks"];
  expect(manualBlock(monthly, d("2026-12-05T03:00:00Z"), d("2026-12-19T12:00:00Z"))).toMatch(/this month/);
  expect(manualBlock(monthly, d("2026-12-05T03:00:00Z"), d("2027-01-02T12:00:00Z"))).toBeNull();
  expect(manualBlock(weekly, d("2026-12-13T07:00:00Z"), d("2026-12-19T12:00:00Z"))).toMatch(/this week/);
  expect(manualBlock(weekly, d("2026-12-13T07:00:00Z"), d("2026-12-20T12:00:00Z"))).toBeNull();
  expect(manualBlock(monthly, null, d("2026-12-19T12:00:00Z"))).toBeNull();
  expect(manualBlock({ workflow: null, every: null, hour: 0, minute: 0 }, null, d("2026-12-19T12:00:00Z"))).toMatch(/No test code/);
});

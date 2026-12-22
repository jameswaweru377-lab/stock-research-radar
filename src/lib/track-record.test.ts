import { describe, expect, it, vi } from "vitest";
import { trackRecord, trackRecordNotes, verdictLabels } from "./track-record";

it("every row has a plain verdict and says where it is used", () => {
  for (const row of trackRecord) {
    expect(Object.keys(verdictLabels)).toContain(row.verdict);
    expect(row.result.length).toBeGreaterThan(20);
    expect(row.usedOnSite.length).toBeGreaterThan(0);
  }
});

it("does not call Ranked proven", () => {
  const lists = trackRecord.filter(row => row.name.startsWith("Ranked list"));
  expect(lists).toHaveLength(2);
  for (const row of lists) expect(row.verdict).toBe("weak");
});

it("every row says what the confidence means and when it is checked next", () => {
  for (const row of trackRecord) {
    expect(row.sure.length).toBeGreaterThan(0);
    expect(row.next.length).toBeGreaterThan(0);
  }
});

it("shows the automatic drift-test result on its card", () => {
  const row = trackRecord.find(r => r.name === "After a big good results day");
  expect(row?.result).toContain("1,446 jumps");
  expect(row?.verdict).toBe("none");
});

import { withResults, type SavedResult } from "./track-record";
import { liveResults } from "./track-results-live.server";
const good: SavedResult = { result: "Live result", verdict: "none", sure: "No edge found", next: "Monthly", recordedAt: "2099-01-01" };
describe("results published by finished runs", () => {
  it("show on the card and win over older recorded text", () => {
    const row = withResults({ "Insider cluster buys": good }).find(r => r.name === "Insider cluster buys")!;
    expect(row.result).toBe("Live result");
    expect(row.verdict).toBe("none");
  });
  it("lose to a newer committed result, and bad data is ignored", () => {
    const drift = withResults({ "After a big good results day": { ...good, recordedAt: "2000-01-01" } }).find(r => r.name === "After a big good results day")!;
    expect(drift.result).not.toBe("Live result");
    const bad = withResults({ "New 52-week highs": { ...good, verdict: "amazing" as never } }).find(r => r.name === "New 52-week highs")!;
    expect(bad.verdict).toBe("none");
    expect(bad.result).toContain("3,514 new highs");
  });
  it("are read from the research-results branch, and a failed read changes nothing", async () => {
    const ok = vi.fn(async (url: string) => new Response(JSON.stringify({ [`k${url.slice(-10)}`]: good })));
    expect(Object.keys(await liveResults(ok as unknown as typeof fetch))).toHaveLength(4);
    expect(ok.mock.calls[0][0]).toContain("/research-results/cards/");
    expect(await liveResults((async () => { throw new Error("offline"); }) as unknown as typeof fetch)).toEqual({});
    expect(await liveResults((async () => new Response("no", { status: 404 })) as unknown as typeof fetch)).toEqual({});
  });
});

it("only the backed Movers warning is green; lists that try to beat the market wait for 24 new months", () => {
  const green = trackRecord.filter(r => r.verdict === "supported").map(r => r.name);
  expect(green).toEqual(["Small-stock jumps"]);
  for (const name of ["Strong and rising", "Strong but down", "10-month average rule on Ranked"])
    expect(trackRecord.find(r => r.name === name), name).toBeDefined();
});


it("distinguishes the later historical period from independent prospective evidence", () => {
  const notes = trackRecordNotes.join(" ");
  expect(notes).toContain("January 2027");
  expect(notes).toContain("not before 2029");
  expect(notes).toContain("not a genuinely prospective test");
  expect(notes).not.toContain("That count starts at December 2025");
  const quality = trackRecord.find(r => r.name === "Ranked, quality score")!;
  expect(quality.verdict).toBe("weak");
  expect(quality.next).toContain("Jan 2027");
  expect(quality.next).toContain("24 completed");
  expect(quality.result).toContain("later historical");
});

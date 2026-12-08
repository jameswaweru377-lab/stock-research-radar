import { describe, expect, it } from "vitest";
import { calculateMoverWindows, moverWindowCacheKey, regularSessionEnd } from "./mover-windows.server";
import { moverWindows } from "./mover-windows";

const bar = (time: string, close: number) => ({ t: "2026-12-07T"+time+":00Z", o: close, h: close, l: close, c: close, v: 100 });

describe("mover windows", () => {
  it("keys mover-window batches only by five-minute slot and feed", () => {
    const slot = Date.parse("2026-12-07T18:30:00Z");
    expect(moverWindowCacheKey(slot, "iex")).toEqual(["mover-window-bars-1m-v2", String(slot), "iex"]);
    expect(moverWindowCacheKey(slot, "delayed_sip")).not.toEqual(moverWindowCacheKey(slot, "iex"));
    expect(moverWindowCacheKey(slot + 300_000, "iex")).not.toEqual(moverWindowCacheKey(slot, "iex"));
  });

  it("exposes the requested intraday windows in chronological order", () => {
    expect(moverWindows).toEqual([[1,"1m"],[2,"2m"],[5,"5m"],[10,"10m"],[15,"15m"],[30,"30m"],[45,"45m"],[60,"1h"],[120,"2h"]]);
  });

  it("calculates exact lookbacks from completed one-minute closes", () => {
    const end = Date.parse("2026-12-07T18:30:00Z");
    const moves = calculateMoverWindows([
      bar("16:29",100), bar("17:29",110), bar("17:44",120), bar("17:59",130),
      bar("18:14",140), bar("18:19",150), bar("18:24",160), bar("18:27",170),
      bar("18:28",180), bar("18:29",200),
    ], end);
    expect(moves[1]).toBeCloseTo(100*(200/180-1));
    expect(moves[2]).toBeCloseTo(100*(200/170-1));
    expect(moves[5]).toBeCloseTo(25);
    expect(moves[10]).toBeCloseTo(100*(200/150-1));
    expect(moves[15]).toBeCloseTo(100*(200/140-1));
    expect(moves[30]).toBeCloseTo(100*(200/130-1));
    expect(moves[45]).toBeCloseTo(100*(200/120-1));
    expect(moves[60]).toBeCloseTo(100*(200/110-1));
    expect(moves[120]).toBeCloseTo(100);
  });

  it("uses the last traded close when a minute had no trade (sparse IEX small caps)", () => {
    const end = Date.parse("2026-12-07T18:30:00Z");
    const moves = calculateMoverWindows([bar("16:50",80),bar("18:27",100),bar("18:29",110)],end);
    expect(moves[1]).toBeCloseTo(10);
    expect(moves[2]).toBeCloseTo(10);
    expect(moves[60]).toBeCloseTo(100*(110/80-1));
    expect(moves[120]).toBeUndefined(); // 16:29 is before the first bar of the session window
  });

  it("uses a latest close up to 10 minutes old, but not older", () => {
    expect(calculateMoverWindows([bar("18:00",100),bar("18:21",120)],Date.parse("2026-12-07T18:30:00Z"))[15]).toBeCloseTo(20);
    expect(calculateMoverWindows([bar("18:00",100),bar("18:18",120)],Date.parse("2026-12-07T18:30:00Z"))).toEqual({});
  });

  it("finds the regular-session end for normal and early-close days", () => {
    expect(new Date(regularSessionEnd("2026-12-07")!).toISOString()).toBe("2026-12-07T21:00:00.000Z");
    expect(new Date(regularSessionEnd("2026-11-27")!).toISOString()).toBe("2026-11-27T18:00:00.000Z");
    expect(regularSessionEnd("2026-12-06")).toBeNull();
  });

  it("excludes baselines from a different session and requires the latest completed close", () => {
    expect(calculateMoverWindows([bar("14:24",100),bar("14:34",110)],Date.parse("2026-12-07T14:35:00Z"))).toEqual({});
    expect(calculateMoverWindows([bar("14:30",100)],Date.parse("2026-12-07T14:50:00Z"))).toEqual({});
  });

  it("does not calculate intraday returns on a closed market day", () => {
    const weekendBar = (time: string, close: number) => ({ t: "2026-12-06T"+time+":00Z", o: close, h: close, l: close, c: close, v: 100 });
    expect(calculateMoverWindows([weekendBar("15:58",180),weekendBar("15:59",200)],Date.parse("2026-12-06T16:00:00Z"))).toEqual({});
  });
});

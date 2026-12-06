import { describe, expect, it } from "vitest";
import { calculateMoverWindows } from "./mover-windows.server";

const bar = (time: string, close: number) => ({ t: "2026-12-07T"+time+":00Z", o: close, h: close, l: close, c: close, v: 100 });
describe("mover windows", () => {
  it("uses completed closes for exact lookbacks and leaves missing windows blank", () => {
    const end = Date.parse("2026-12-07T16:00:00Z");
    const moves = calculateMoverWindows([bar("15:40",100), bar("15:50",105), bar("15:55",110), bar("16:00",200)],end);
    expect(moves[5]).toBeCloseTo(100*(110/105-1));
    expect(moves[15]).toBeCloseTo(10);
    expect(moves[10]).toBeUndefined();
  });

  it("excludes baselines from a different session and requires the latest close", () => {
    expect(calculateMoverWindows([bar("14:25",100), bar("14:30",110)],Date.parse("2026-12-07T14:35:00Z"))).toEqual({});
    expect(calculateMoverWindows([bar("14:40",100)],Date.parse("2026-12-07T14:50:00Z"))).toEqual({});
  });
});

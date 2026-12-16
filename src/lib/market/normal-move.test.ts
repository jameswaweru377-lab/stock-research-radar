import { expect, it } from "vitest";
import { normalMove } from "./normal-move";

it("gives the middle daily move and ignores one huge day", () => {
  const closes = [100]; for (let i = 0; i < 21; i++) closes.push(closes.at(-1)! * (i === 5 ? 2 : i % 2 ? .98 : 1.02));
  expect(normalMove(closes)).toBeCloseTo(2);
});
it("stays empty with too few days", () => expect(normalMove([1, 2, 3])).toBeNull());

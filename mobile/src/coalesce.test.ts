import {expect, it, vi} from "vitest";
import {coalesce} from "./coalesce";

it("loads once more when asked during a load, and everyone waits for that one", async () => {
  const finish: ((worked: boolean) => void)[] = [], load = vi.fn(() => new Promise<boolean>(resolve => {finish.push(resolve);})), run = coalesce(load);
  const first = run(), second = run(), third = run();
  expect(load).toHaveBeenCalledTimes(1);
  finish[0]!(true);
  await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  finish[1]!(false);
  expect(await Promise.all([first, second, third])).toEqual([false, false, false]);
  void run();
  expect(load).toHaveBeenCalledTimes(3);
});

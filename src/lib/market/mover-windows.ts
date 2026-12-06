export const moverWindows = [
  [
  [1, "1m"],
  [2, "2m"],
  [5, "5m"],
  [10, "10m"],
  [15, "15m"],
  [30, "30m"],
  [45, "45m"],
  [60, "1h"],
  [120, "2h"],
] as const;
export type MoverWindow = (typeof moverWindows)[number][0];

/** The middle (median) size of a day's move in percent, up or down. Needs at least 20 days. */
export function normalMove(closes: readonly number[] | undefined): number | null {
  if (!closes || closes.length < 21) return null;
  const moves = closes.slice(1).map((close, i) => Math.abs(close / closes[i] - 1) * 100).sort((a, b) => a - b), middle = Math.floor(moves.length / 2);
  return moves.length % 2 ? moves[middle] : (moves[middle - 1] + moves[middle]) / 2;
}

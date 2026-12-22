/** The biggest move on screen, at least 3%, so a quiet day stays pale. Every map on one page should share it. */
export const heatScale = (changes: readonly (number | null | undefined)[]) => Math.max(3, ...changes.map(c => c != null && Number.isFinite(c) ? Math.abs(c) : 0));
const mix = (a: readonly number[], b: readonly number[], t: number) => "#" + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, "0")).join("");
const green = { pale: [143, 211, 165], deep: [10, 74, 32] }, red = { pale: [240, 163, 160], deep: [122, 18, 14] };
/** Block colour from the day's move: smooth green for a rise, smooth red for a fall, grey for no move.
 * The biggest move on screen (or 3%, whichever is bigger) gets the deepest shade. The square root keeps a 10% move
 * visible beside a 90% one (about a third of full colour, not a ninth). */
export function heatTone(change: number | null | undefined, scale = 3) {
  if (change == null || !Number.isFinite(change) || Math.abs(change) < 0.05) return { k: "#5b6770", ink: "#fff", sub: "#e3e8ec", t: 0 };
  const t = Math.min(1, Math.sqrt(Math.abs(change) / Math.max(3, scale))), side = change > 0 ? green : red, dark = t >= 0.45;
  return { k: mix(side.pale, side.deep, t), ink: dark ? "#fff" : "#13202b", sub: dark ? "#eef3f0" : "#2a3640", t };
}

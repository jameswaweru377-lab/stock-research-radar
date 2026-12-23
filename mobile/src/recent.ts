/** Eight stocks at most, newest first, each once. */
export const withRecent = (list: string[], symbol: string) => [symbol, ...list.filter(item => item !== symbol)].slice(0, 8);
export function parseRecent(saved: string | null): string[] {
  try {const list: unknown = JSON.parse(saved ?? "[]"); return Array.isArray(list) ? list.filter(item => typeof item === "string") : [];} catch {return [];}
}

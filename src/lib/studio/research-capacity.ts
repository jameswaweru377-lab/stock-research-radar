import { researchSymbols } from "../data/seed";

/** Bounded research pool, not a promise of forty valid scores. */
export const RESEARCH_POOL_LIMIT = 40;
export const DISCOVERED_RESEARCH_LIMIT = Math.max(0, RESEARCH_POOL_LIMIT - researchSymbols.length);
export const DISCOVERY_GROUP_SIZE = 10;
/** Keep each request below both the price and news provider limits. */
export function discoveryCohorts(symbols: readonly string[]): string[][] {
  const sorted = [...new Set(symbols)].sort().slice(0, DISCOVERED_RESEARCH_LIMIT);
  return Array.from({length:Math.ceil(sorted.length / DISCOVERY_GROUP_SIZE)},(_,i)=>sorted.slice(i*DISCOVERY_GROUP_SIZE,(i+1)*DISCOVERY_GROUP_SIZE));
}

import { researchSymbols } from "../data/seed";
import { DISCOVERED_RESEARCH_LIMIT } from "./research-capacity";
import type { NewsEvidence } from "./types";

export const baselineNewsSymbols: string[] = [...researchSymbols,"SPY"];
const baseline = new Set(baselineNewsSymbols);
export function validNewsScope(value:unknown): value is string[]{
  return Array.isArray(value)&&value.length>=baseline.size&&value.length<=baseline.size+DISCOVERED_RESEARCH_LIMIT&&
    new Set(value).size===value.length&&baselineNewsSymbols.every(s=>value.includes(s))&&value.every(s=>typeof s==="string"&&/^[A-Z][A-Z0-9]{0,9}$/.test(s));
}
export function hasNewsCoverage(news:NewsEvidence,symbol:string,discovered=false):boolean{
  // Legacy fixtures and curated-only snapshots cannot authorize a new candidate.
  return news.coveredSymbols===undefined?!discovered:validNewsScope(news.coveredSymbols)&&news.coveredSymbols.includes(symbol);
}

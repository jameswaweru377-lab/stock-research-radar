import { describe, expect, it } from "vitest";
import { comparableMoves, researchTileSize } from "./market-heatmap";
import type { CompanyResearch, PerformanceEvidence } from "../lib/studio/types";

const evidence = { status: "ok", asOf: "2026-11-27", source: "Alpaca IEX", adjustmentMethod: "split", returns: { "1d": 1.5 } } as PerformanceEvidence;
const company = (symbol: string, changes: Partial<PerformanceEvidence> = {}) => ({ symbol, name: symbol, performance: {...evidence, ...changes} }) as CompanyResearch;
describe("market pulse evidence", () => {
  it("includes only comparable valid current closes and preserves signs", () => {
    const moves = comparableMoves([company("YES"), company("NEG", {returns: {...evidence.returns, "1d": -2}}), company("STALE",{status:"stale"}), company("OLD",{asOf:"2026-11-26"}), company("OTHER",{source:"different"}), company("NAN",{returns:{...evidence.returns,"1d":NaN}}), company("MISSING",{returns:{...evidence.returns,"1d":null}})], evidence);
    expect(moves.map(m=>[m.symbol,m.change])).toEqual([["NEG",-2],["YES",1.5]]);
  });
  it("fails closed without valid benchmark", () => {
    expect(comparableMoves([company("YES")], null)).toEqual([]);
    expect(comparableMoves([company("YES")], {...evidence,status:"stale"})).toEqual([]);
    expect(comparableMoves([company("YES")], {...evidence,asOf:"2026-02-31"})).toEqual([]);
  });
});

 describe("research shortlist tile sizing", () => {
  it("sizes strong positive and negative moves equally and distinct from smaller moves", () => {
    expect([researchTileSize(8,10), researchTileSize(-10,10), researchTileSize(4,10), researchTileSize(1,10)]).toEqual(["large","large","medium","small"]);
  });
  it("keeps missing, flat and non-finite moves compact", () => {
    expect([researchTileSize(undefined,10),researchTileSize(0,0),researchTileSize(NaN,10)]).toEqual(["small","small","small"]);
  });
});

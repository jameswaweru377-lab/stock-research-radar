import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { TechnicalValidationSummary } from "./technical-validation";
import evidence from "../lib/data/technical-validation-summary.json";

describe("published technical-validation aggregate", () => {
  it("makes rejected historical evidence and the actual like-budget comparison visible", () => {
    const html=renderToStaticMarkup(<TechnicalValidationSummary />);
    expect(html).toContain("Strategy rejected");
    expect(html).toContain("ANF");
    expect(html).toContain("SPY");
    expect(html).toContain("-2.69%");
    expect(html).toContain("-0.40%");
    expect(html).toContain("+1.72%");
    expect(html).toContain("7 complete test folds");
    expect(html).toContain("0 of 7");
    expect(html).toContain("2026-11-28 21:28 UTC");
    expect(html).toContain("does not validate the composite research score");
    expect(html).toContain("No real trades");
  });
  it("contains only aggregate results, exact source dates and no price series or simulated individual fills", () => {
    expect(evidence).toMatchObject({
      status:"historical_import_unverified",asset:"ANF",benchmark:"SPY",
      retrievedAt:"2026-11-28T21:28:50.194Z",observations:752,
      firstSession:"2023-11-29",lastSession:"2026-11-27",mechanicalPass:false,
      researchQualified:false,compositeScoreValidated:false,liveExecution:false,
      filledSides:18,unusedTailSessions:59,foldsBeatingBoth:0,
    });
    expect(evidence.folds).toHaveLength(7);
    expect(evidence.folds.every((f,i)=>i===0||f.testStart>evidence.folds[i-1].testEnd)).toBe(true);
    expect(evidence.folds[0].testStart).toBe("2024-11-29");
    expect(evidence.folds.at(-1)?.testEnd).toBe("2026-09-03");
    expect(evidence.folds.reduce((sum,f)=>sum+f.filledSides,0)).toBe(18);
    const details=JSON.stringify(evidence);
    for (const disallowed of ["equity_curve","fill_price","reference_price","csv_text","sha256","shares","asset_bars","benchmark_bars","api_key","token"]) {
      expect(details).not.toContain(`"${disallowed}"`);
    }
  });
});

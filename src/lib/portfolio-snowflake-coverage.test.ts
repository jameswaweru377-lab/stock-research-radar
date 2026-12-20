import {expect,it} from "vitest";
import {snowflakeCoverageGaps,type SnowflakeEvidence} from "./portfolio-snowflake";

const row=(label:string,valueCents:number|null,account="Demo")=>({label,valueCents,account,shares:"1"});
const base:SnowflakeEvidence={session:"2026-12-18",generatedAt:"2026-12-18T22:00:00Z",source:"fixture",fiscalYear:null,balanceSheet:null,fundamentalsFetchedAt:null,
 issuers:{AAA:{issuer:"0000000001",value:null,growth:0,profitability:null,health:null}},
 reasons:{AAA:{value:"peers-insufficient",profitability:"cash-flow-missing",health:"balance-missing"},BBB:{value:"fund",growth:"fund",profitability:"fund",health:"fund",diversification:"fund"}}};
it("explains the largest portfolio gaps, merges duplicate positions, and keeps missing values out of weights",()=>{
 const rows=[row("AAA",300),row("AAA",100,"Demo2"),row("BBB",400),row("Odd holding label",200),row("CCC",null),row("DDD",0)];
 const gaps=snowflakeCoverageGaps(rows,"value",base,["AAA","BBB","CCC","DDD"]);
 expect(gaps).toEqual([
  {label:"AAA",reason:"peers-insufficient",weight:.4},
  {label:"BBB",reason:"fund",weight:.4},
  {label:"Odd holding label",reason:"label-unverified",weight:.2},
  {label:"CCC",reason:"value-missing",weight:null}
 ]);
});
it("does not call zero evidence unavailable or confuse provider failure with missing company disclosures",()=>{
 expect(snowflakeCoverageGaps([row("AAA",100)],"growth",base,["AAA"])).toEqual([]);
 expect(snowflakeCoverageGaps([row("AAA",100)],"growth",null,["AAA"])[0]?.reason).toBe("evidence-unavailable");
 expect(snowflakeCoverageGaps([row("CCC",100)],"growth",base,["CCC"])[0]?.reason).toBe("listing-not-matched");
 expect(snowflakeCoverageGaps([row("DDD",100)],"growth",base,["AAA"])[0]?.reason).toBe("outside-lookup");
 expect(snowflakeCoverageGaps([row("AAA",100)],"value",{...base,reasons:undefined},["AAA"])[0]?.reason).toBe("reason-not-recorded");
});

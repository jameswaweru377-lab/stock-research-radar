import {describe,expect,it} from "vitest";
import {providerCoverage} from "./provider-coverage";

describe("provider coverage inventory",()=>{
  it("separates implementation coverage from configuration and never implies verified live data",()=>{
    const rows=providerCoverage({});
    expect(rows.map(r=>r.name)).toEqual(["SEC EDGAR","Alpaca","Finnhub"]);
    expect(rows.map(r=>[r.supported,r.groups.length,r.percent])).toEqual([[13,14,92.9],[9,10,90],[12,12,100]]);
    for(const row of rows){
      expect(row.configured).toBe(false);
      expect(row.groups.length).toBeGreaterThan(8);
      expect(row.supported+row.partial+row.remaining).toBe(row.groups.length);
      expect(new Set(row.groups.map(g=>g.id)).size).toBe(row.groups.length);
    }
  });
  it("shows credentials as unverified configuration and never returns keys",()=>{
    const rows=providerCoverage({SEC_USER_AGENT:"Research contact contact@research-lab.edu",ALPACA_API_KEY:"secret-a",ALPACA_API_SECRET:"secret-b",RADAR_PRIVATE_SITE_ENABLED:"true",RADAR_FINNHUB_ENABLED:"true",FINNHUB_API_KEY:"private-finnhub"});
    expect(rows.map(r=>r.configured)).toEqual([true,true,true]);
    expect(rows.slice(1).map(r=>r.extendedConfigured)).toEqual([false,false]);
    expect(JSON.stringify(rows)).not.toMatch(/private-finnhub|secret-a|secret-b|contact@research-lab.edu/);
    expect(rows.flatMap(r=>r.groups).filter(g=>g.status==="partial").map(g=>g.id)).toEqual(["beneficial","actions"]);
  });
});

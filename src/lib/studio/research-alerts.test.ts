import { describe, expect, it } from "vitest";
import { clearResearchAlerts, observeResearchSnapshot, readResearchAlerts, setResearchAlertsEnabled, researchAlertsStorageKey, describeResearchAlert, resetResearchAlerts, removeResearchAlert, markResearchAlertsRead, readResearchReadIds } from "./research-alerts";
const at = new Date("2026-11-28T16:00:00Z");
const later = (minutes: number) => new Date(at.getTime() + minutes * 60_000);
const time = (minutes: number) => later(minutes).toISOString();
function memory() { const map = new Map<string,string>(); return { getItem: (k: string) => map.get(k) ?? null, setItem: (k:string,v:string) => {map.set(k,v);} }; }
function snapshot(minutes: number) {
  const p = (symbol:string) => ({ symbol, status: "ok", asOf: "2026-11-27", retrievedAt: time(minutes), latestClose: 100, adjustmentMethod: "split", returns: { "1d": 1.2 } });
  return { generatedAt: time(minutes), liveExecution: false, market: { benchmark:"SPY", regime: "Bullish trend", performance: p("SPY") }, companies: [{ symbol: "NVDA", status: "researched", score: 80, performance: p("NVDA"), fundamentals: {symbol: "NVDA", status: "ok", asOf: "2026-09-30", retrievedAt: time(minutes)} }], news: { status: "ok", retrievedAt: time(minutes), items: [] as Array<Record<string,unknown>> } };
}
const article = (id: string, minutes: number, unconfirmedSymbols: string[] = []) => ({id, publishedAt:time(minutes), symbols:["NVDA"], unconfirmedSymbols, material:true, category:"leadership", headline:"RAW HEADLINE", summary:"RAW SUMMARY"});

describe("local evidence-change alerts", () => {
  it("defaults off, creates no initial alerts, and stores only compact metadata after consent", () => {
    const disk = memory();
    expect(observeResearchSnapshot(snapshot(0), at, disk).status).toBe("off");
    expect(disk.getItem(researchAlertsStorageKey)).toBeNull();
    expect(setResearchAlertsEnabled(true, disk)).toBe(true);
    const first=snapshot(0); first.news.items=[article("initial", -1)];
    expect(observeResearchSnapshot(first, at, disk).status).toBe("baseline");
    expect(readResearchAlerts(disk).alerts).toEqual([]);
    expect(disk.getItem(researchAlertsStorageKey)).not.toMatch(/RAW HEADLINE|RAW SUMMARY/);
  });
  it("records newly reported confirmed material developments, ranking/evidence changes and market classification changes", () => {
    const disk=memory();setResearchAlertsEnabled(true,disk); observeResearchSnapshot(snapshot(0),at,disk);
    const next=snapshot(5); next.market.regime="Bearish trend"; next.companies[0].status="under-review"; next.companies[0].score=null as unknown as number; next.companies[0].fundamentals.status="partial"; next.news.items=[article("new",3),article("unverified",4,["NVDA"])];
    expect(observeResearchSnapshot(next,later(5),disk).status).toBe("compared");
    const held={...next,generatedAt:time(25),news:{...next.news,retrievedAt:time(25)}};
    observeResearchSnapshot(held,later(25),disk);
    const alerts=readResearchAlerts(disk).alerts;
    expect(alerts.map(a=>a.kind)).toEqual(expect.arrayContaining(["material", "ranking", "regime"]));
    expect(alerts.map(a=>a.kind)).not.toContain("fundamentals");
    expect(alerts.filter(a=>a.kind==="material")).toHaveLength(1);
    expect(describeResearchAlert(alerts.find(a=>a.kind==="material")!).title).toMatch(/NVDA/);
    expect(disk.getItem(researchAlertsStorageKey)).not.toContain("RAW HEADLINE");
    expect(observeResearchSnapshot(held,later(26),disk).status).toBe("unchanged");
    expect(readResearchAlerts(disk).alerts).toHaveLength(alerts.length);
  });
  it("rejects stale/out-of-order/malformed snapshots; never replays lost or older news", () => {
    const disk=memory();setResearchAlertsEnabled(true,disk);observeResearchSnapshot(snapshot(0),at,disk);
    expect(observeResearchSnapshot(snapshot(-5),later(1),disk).status).toBe("unchanged");
    expect(observeResearchSnapshot(snapshot(1),later(20),disk).status).toBe("rejected");
    const invalid=snapshot(5); invalid.companies.push(invalid.companies[0]); expect(observeResearchSnapshot(invalid,later(5),disk).status).toBe("rejected");
    const lost=snapshot(6); lost.news.status="unavailable"; observeResearchSnapshot(lost,later(6),disk);
    const restored=snapshot(7); restored.news.items=[article("aftergap",6)]; observeResearchSnapshot(restored,later(7),disk);
    expect(readResearchAlerts(disk).alerts.filter(a=>a.kind==="material")).toEqual([]);
    const fresh=snapshot(8); fresh.news.items=[article("old", -180),article("aftergap",6),article("new",8)]; observeResearchSnapshot(fresh,later(8),disk);
    expect(readResearchAlerts(disk).alerts.filter(a=>a.kind==="material")).toHaveLength(1);
  });
  it("clears history safely, disables collection, and re-baselines without replay after opting in again", () => {
    const disk=memory();setResearchAlertsEnabled(true,disk);observeResearchSnapshot(snapshot(0),at,disk);
    const change=snapshot(5);change.market.regime="Crisis conditions";observeResearchSnapshot(change,later(5),disk);
    const still=snapshot(25);still.market.regime="Crisis conditions";observeResearchSnapshot(still,later(25),disk);
    expect(readResearchAlerts(disk).alerts).toHaveLength(1);
    expect(clearResearchAlerts(disk)).toBe(true);expect(readResearchAlerts(disk).alerts).toEqual([]);
    setResearchAlertsEnabled(false,disk);expect(observeResearchSnapshot(snapshot(26),later(26),disk).status).toBe("off");
    setResearchAlertsEnabled(true,disk);expect(observeResearchSnapshot(snapshot(27),later(27),disk).status).toBe("baseline");expect(readResearchAlerts(disk).alerts).toEqual([]);
  });
  it("bounds stored history, does not infer changes from a new universe member and rebases after a long gap", () => {
    const disk=memory();setResearchAlertsEnabled(true,disk);observeResearchSnapshot(snapshot(0),at,disk);
    for(let i=1;i<=48;i++){
      for(const minute of [i*40,i*40+20]){
        const s=snapshot(minute); s.market.regime=i%2?"Bearish trend":"Bullish trend";
        observeResearchSnapshot(s,later(minute),disk);
      }
    }
    expect(readResearchAlerts(disk).alerts).toHaveLength(40);
    const expanded=snapshot(1945);const newCompany={...expanded.companies[0],symbol:"MSFT",performance:{...expanded.companies[0].performance,symbol:"MSFT"},fundamentals:{...expanded.companies[0].fundamentals,symbol:"MSFT"}};
    expanded.companies.push(newCompany);expect(observeResearchSnapshot(expanded,later(1945),disk).added).toBe(0);
    const gap=snapshot(20_000);gap.market.regime="Crisis conditions";
    expect(observeResearchSnapshot(gap,later(20_000),disk)).toEqual({status:"baseline",added:0});
  });
  it("never overwrites corrupt or unavailable local state without explicit reset",()=>{
    const disk=memory();disk.setItem(researchAlertsStorageKey,"{bad}");
    expect(readResearchAlerts(disk).status).toBe("invalid");
    expect(observeResearchSnapshot(snapshot(0),at,disk).status).toBe("unavailable");
    expect(setResearchAlertsEnabled(true,disk)).toBe(false);expect(disk.getItem(researchAlertsStorageKey)).toBe("{bad}");
    expect(resetResearchAlerts(disk)).toBe(true);expect(readResearchAlerts(disk).enabled).toBe(false);
    const blocked={getItem:()=>{throw Error("blocked")},setItem:()=>{throw Error("blocked")}};
    expect(observeResearchSnapshot(snapshot(0),at,blocked).status).toBe("unavailable");
  });

  it("deletes one alert and remembers read ones",()=>{
    const disk=memory();
    const alert={id:"material:e1:NVDA",kind:"material",symbol:"NVDA",eventId:"e1",category:"leadership",publishedAt:"2026-11-27T17:00:00.000Z",observedAt:"2026-11-27T17:05:00.000Z"};
    disk.setItem(researchAlertsStorageKey,JSON.stringify({version:1,enabled:true,baseline:null,alerts:[alert]}));
    expect(markResearchAlertsRead([alert.id,alert.id],disk)).toBe(true);expect(readResearchReadIds(disk)).toEqual([alert.id]);
    expect(removeResearchAlert(alert.id,disk)).toBe(true);expect(readResearchAlerts(disk).alerts).toEqual([]);
  });
});

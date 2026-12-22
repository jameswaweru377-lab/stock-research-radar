import {expect,it} from "vitest";
import {isLatestTwelveMonths,latestTwelveMonths,twelveMonths} from "./latest-twelve-months";
import type {SecCompanyFactsPayload,SecObservation,SecSubmissionPayload} from "./types";

const cik="0000000042",now=Date.parse("2026-12-21T00:00:00Z");
const k=(start:string,end:string,val:number,filed="2026-02-20"):SecObservation=>({start,end,val,form:"10-K",filed});
const q=(start:string,end:string,val:number,filed:string):SecObservation=>({start,end,val,form:"10-Q",filed});
const b=(end:string,val:number,form="10-Q"):SecObservation=>({end,val,form,filed:"2026-11-05"});
// Calendar fiscal year. Sales: 2022 100, 2023 120, 2024 140, 2025 160; nine months 2025 110, nine months 2026 150.
const sales=[k("2022-01-01","2022-12-31",100,"2023-02-20"),k("2023-01-01","2023-12-31",120,"2024-02-20"),k("2024-01-01","2024-12-31",140,"2025-02-20"),
 k("2025-01-01","2025-12-31",160),q("2025-01-01","2025-09-30",110,"2025-11-05"),q("2026-01-01","2026-09-30",150,"2026-11-05"),
 // Nine months 2023 (for the twelve months ending September 2023) and nine months 2022.
 q("2023-01-01","2023-09-30",85,"2023-11-05"),q("2022-01-01","2022-09-30",70,"2022-11-05")];
const usd=(rows:SecObservation[])=>({units:{USD:rows}});
const facts=(extra:Record<string,SecObservation[]>={}):SecCompanyFactsPayload=>({cik:42,entityName:"Synthetic company",facts:{"us-gaap":{
 Revenues:usd(sales),
 NetIncomeLoss:usd([k("2025-01-01","2025-12-31",16),q("2025-01-01","2025-09-30",11,"2025-11-05"),q("2026-01-01","2026-09-30",20,"2026-11-05")]),
 NetCashProvidedByUsedInOperatingActivities:usd([k("2025-01-01","2025-12-31",30),q("2025-01-01","2025-09-30",20,"2025-11-05"),q("2026-01-01","2026-09-30",25,"2026-11-05")]),
 PaymentsToAcquirePropertyPlantAndEquipment:usd([k("2025-01-01","2025-12-31",10),q("2025-01-01","2025-09-30",7,"2025-11-05"),q("2026-01-01","2026-09-30",9,"2026-11-05")]),
 Assets:usd([b("2025-12-31",180,"10-K"),b("2026-09-30",200)]),Liabilities:usd([b("2026-09-30",80)]),
 AssetsCurrent:usd([b("2026-09-30",90)]),LiabilitiesCurrent:usd([b("2026-09-30",45)]),
 ...Object.fromEntries(Object.entries(extra).map(([tag,rows])=>[tag,usd(rows)])),
}}});
const sub:SecSubmissionPayload={cik,name:"Synthetic company",sic:"3572",tickers:["AAA"],filings:{recent:{accessionNumber:["0000000042-26-000009"],form:["10-Q"]}}};

it("adds the later year to date and takes off the same months a year earlier",()=>{
 expect(twelveMonths(sales)).toEqual({value:160+150-110,end:"2026-09-30",start:"2025-10-01"});
 // Before the later quarterly report, the full year itself.
 expect(twelveMonths(sales,Date.parse("2026-03-01"))).toMatchObject({value:160,end:"2025-12-31"});
 // A missing year-earlier figure leaves the full year, never an unbalanced sum.
 expect(twelveMonths(sales.filter(r=>r.end!=="2025-09-30"))).toMatchObject({value:160,end:"2025-12-31"});
});

it("scores growth, margins and the latest balance sheet on one twelve-month window",()=>{
 const t=latestTwelveMonths(facts(),sub,cik,"AAA",now)!;
 expect(t.end).toBe("2026-09-30");
 // Twelve months to September 2023: 100 + 85 - 70 = 115; to September 2026: 200. Three-year average.
 expect(t.growth?.years).toBe(3);
 expect(t.growth!.percent).toBeCloseTo(((200/115)**(1/3)-1)*100,6);
 expect(t.netMargin).toBeCloseTo((16+20-11)/200*100,6);
 expect(t.fcfMargin).toBeCloseTo(((30+25-20)-(10+9-7))/200*100,6);
 expect(t.balance).toEqual({date:"2026-09-30",liabilitiesToAssets:.4,currentRatio:2});
 expect(isLatestTwelveMonths(t)).toBe(true);
 expect(isLatestTwelveMonths({...t,growth:{percent:1,years:4}})).toBe(false);
});

it("never mixes windows, and leaves a measure out rather than guessing",()=>{
 // Cash flow filed only for the full year cannot pair with twelve months to September.
 const yearOnly=facts({NetCashProvidedByUsedInOperatingActivities:[k("2025-01-01","2025-12-31",30)]});
 expect(latestTwelveMonths(yearOnly,sub,cik,"AAA",now)?.fcfMargin).toBeNull();
 // Banks keep Health withheld; another ticker or issuer gets nothing.
 expect(latestTwelveMonths(facts(),{...sub,sic:"6021"},cik,"AAA",now)).toMatchObject({financial:true,balance:null});
 expect(latestTwelveMonths(facts(),sub,cik,"BBB",now)).toBeNull();
 // Sales last reported long ago are not "latest".
 expect(latestTwelveMonths(facts(),sub,cik,"AAA",Date.parse("2028-06-01"))).toBeNull();
});

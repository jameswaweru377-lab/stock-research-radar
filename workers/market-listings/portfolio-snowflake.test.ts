import {expect,it} from "vitest";
import {buildPortfolioEvidence} from "./portfolio-snowflake";
import type {SnapshotMeta,SnapshotSymbolRow} from "../../src/lib/market/listing-snapshot";
import type {SecFundamentals,SecFundamentalsFile} from "../../src/lib/market/sec-fundamentals";

const now=Date.parse("2026-12-19T12:00:00Z"),session="2026-12-18";
const meta={session,generatedAt:"2026-12-18T22:00:00Z"} as SnapshotMeta;
const make=(n:number,close=20,match=session):SnapshotSymbolRow=>({symbol:"X"+n,cik:String(n).padStart(10,"0"),name:"Company "+n,exchange:"Nasdaq",industry:{sic:"3572",description:"Storage"},session:{date:match,close,volume:100,change:0,relativeVolume:null}});
const rows=[make(1),make(2,10),make(3,20),make(4,30),make(5,60,"2026-12-17")];
const facts=(cik?:string):SecFundamentals=>({cik,revenue:200,revenuePrior:100,netIncome:20,operatingCashFlow:30,capex:10,dilutedShares:20,assets:140,liabilities:49,equity:91,currentAssets:53,currentLiabilities:28});
const file:SecFundamentalsFile={version:1,fetchedAt:"2026-12-18T10:00:00Z",source:"fixture",fiscalYear:"CY2025",balanceSheet:"CY2025Q4I",byTicker:Object.fromEntries(rows.map(r=>[r.symbol,facts(r.cik)]))};
const sectors=new Map([["3572",rows]]);
it("uses matched issuer IDs and valid same-session peer multiples without leaking peer data",()=>{
 const m=buildPortfolioEvidence(meta,[rows[0]],sectors,file,now);
 expect(m).toMatchObject({session,fiscalYear:"CY2025",issuers:{X1:{value:50,growth:100,profitability:70}}});
 expect(Object.keys(m.issuers)).toEqual(["X1"]);
});
it("withholds old ticker-only caches, issuer mismatches, stale frames and stale closes",()=>{
 const run=(f:SecFundamentalsFile)=>buildPortfolioEvidence(meta,[rows[0]],sectors,f,now).issuers.X1;
 expect(run({...file,byTicker:{...file.byTicker,X1:facts()}})).toMatchObject({value:null,growth:null,profitability:null,health:null});
 expect(run({...file,byTicker:{...file.byTicker,X1:facts(rows[1].cik)}}).value).toBeNull();
 expect(run({...file,fetchedAt:"2026-10-18T10:00:00Z"}).growth).toBeNull();
 expect(run({...file,byTicker:{...file.byTicker,X4:facts()}}).value).toBeNull();
 expect(run({...file,checks:{X1:{verdict:"likely-error",reasons:["fixture"]}}}).profitability).toBeNull();
});

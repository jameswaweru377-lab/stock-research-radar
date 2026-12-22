import {expect,it} from "vitest";
import {buildPortfolioEvidence} from "./portfolio-snowflake";
import type {SnapshotMeta,SnapshotSymbolRow} from "../../src/lib/market/listing-snapshot";
import type {SecFundamentals,SecFundamentalsFile} from "../../src/lib/market/sec-fundamentals";

const now=Date.parse("2026-12-19T12:00:00Z"),session="2026-12-18";
const meta={session,generatedAt:"2026-12-18T22:00:00Z"} as SnapshotMeta;
const make=(n:number,close=20,match=session):SnapshotSymbolRow=>({symbol:"X"+n,cik:String(n).padStart(10,"0"),name:"Company "+n,exchange:"Nasdaq",industry:{sic:"3572",description:"Storage"},session:{date:match,close,volume:100,change:0,relativeVolume:null}});
const rows=[make(1),make(2,10),make(3,20),make(4,30),make(5,60,"2026-12-17"),make(6,15),make(7,25)];
const facts=(cik?:string):SecFundamentals=>({cik,revenue:200,revenuePrior:100,netIncome:20,operatingCashFlow:30,capex:10,dilutedShares:20,assets:140,liabilities:49,equity:91,currentAssets:53,currentLiabilities:28});
const file:SecFundamentalsFile={version:1,fetchedAt:"2026-12-18T10:00:00Z",source:"fixture",fiscalYear:"CY2025",balanceSheet:"CY2025Q4I",byTicker:Object.fromEntries(rows.map(r=>[r.symbol,facts(r.cik)]))};
const sectors=new Map([["3572",rows]]);
it("uses matched issuer IDs and valid same-session peer multiples without leaking peer data",()=>{
 const m=buildPortfolioEvidence(meta,[rows[0]],sectors,file,now);
 expect(m).toMatchObject({session,fiscalYear:"CY2025",issuers:{X1:{value:50,growth:100,profitability:70}}});
 expect(m.scoreInputs?.X1).toMatchObject({growth:{percent:100,years:1,from:100,to:200},profitability:{netMargin:10,fcfMargin:10},health:{liabilitiesToAssets:.35},value:{basis:"earnings",peers:5}});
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

it("reports the first concrete cached blocker without changing scores",()=>{
 const r=(rs:SnapshotSymbolRow[],f:SecFundamentalsFile|null)=>buildPortfolioEvidence(meta,rs,sectors,f,now);
 const legacy={...file,byTicker:{...file.byTicker,X1:facts()}};
 expect(r([rows[0]],legacy).reasons?.X1?.growth).toBe("cache-issuer-missing");
 expect(r([rows[0]],null).reasons?.X1?.growth).toBe("cache-missing");
 expect(r([rows[0]],{...file,fetchedAt:"2026-09-01T00:00:00Z"}).reasons?.X1?.growth).toBe("cache-stale");
 expect(r([rows[0]],{...file,byTicker:{...file.byTicker,X1:facts(rows[1].cik)}}).reasons?.X1?.growth).toBe("issuer-mismatch");
 expect(r([{...rows[0],etf:true}],file).reasons?.X1?.diversification).toBe("fund");
 expect(r([{...rows[0],session:undefined}],file).reasons?.X1?.value).toBe("close-missing");
 const sparse={...file,byTicker:{X1:{...facts(rows[0].cik),revenuePrior:null,capex:null}}};
 expect(r([rows[0]],sparse).reasons?.X1).toEqual({value:"peers-insufficient",growth:"prior-sales-missing",profitability:"cash-flow-missing"});
 expect(r([rows[0]],file).reasons?.X1).toBeUndefined();
});
it("compares with every priced same-industry peer among the 32 most traded, needing five",()=>{
 const extra=[make(10,5),make(11,40),make(12,50)];
 const fullFile={...file,byTicker:{...file.byTicker,...Object.fromEntries(extra.map(r=>[r.symbol,facts(r.cik)]))}};
 const crunch=(group:SnapshotSymbolRow[])=>buildPortfolioEvidence(meta,[rows[0]],new Map([["3572",group]]),fullFile,now);
 // Four priced peers are not enough; listings without a weekly frame never count.
 expect(crunch([rows[0],rows[1],rows[2],rows[3],rows[5],...Array.from({length:6},(_,i)=>make(i+20))]).issuers.X1.value).toBeNull();
 // Peers far down the list still count, up to the 32nd listing, and the count is reported.
 const far=crunch([rows[0],rows[1],rows[2],...Array.from({length:20},(_,i)=>make(i+20)),...extra]);
 expect(far.issuers.X1.value).toBe(50);
 expect(far.valuePeers).toEqual({X1:5});
 expect(crunch([rows[0],rows[1],rows[2],...Array.from({length:30},(_,i)=>make(i+20)),...extra]).issuers.X1.value).toBeNull();
 expect(crunch([rows[0],rows[1],rows[2],...extra.map(r=>({...r,industry:{sic:"9999",description:"Other"}}))]).issuers.X1.value).toBeNull();
});
it("adds cash against debt to Health only where debt is reported",()=>{
 const withDebt={...file,byTicker:{...file.byTicker,X1:{...facts(rows[0].cik),cash:30,longTermDebt:60}}};
 const debtless=buildPortfolioEvidence(meta,[rows[0]],sectors,file,now);
 const both=buildPortfolioEvidence(meta,[rows[0]],sectors,withDebt,now);
 expect(debtless.healthCashDebt).toEqual({X1:false});
 expect(both.healthCashDebt).toEqual({X1:true});
 expect(both.issuers.X1.health).toBeCloseTo((debtless.issuers.X1.health!*2+50)/3,6);
});

it("exports a bounded fallback group only for verified unscored peers on the same session",()=>{
 const thin={...file,byTicker:{...file.byTicker,X1:{...facts(rows[0].cik),dilutedShares:null}}};
 const r=buildPortfolioEvidence(meta,[rows[0]],sectors,thin,now);
 expect(r.valueCandidates?.X1.peers.map(x=>x.symbol)).toEqual(["X2","X3","X4","X6","X7"]);
 expect(buildPortfolioEvidence(meta,[rows[0]],sectors,file,now).valueCandidates).toBeUndefined();
 const wrong={...thin,byTicker:{...thin.byTicker,X4:facts(rows[1].cik)}};
 expect(buildPortfolioEvidence(meta,[rows[0]],sectors,wrong,now).valueCandidates?.X1.peers.map(x=>x.symbol)).toEqual(["X2","X3","X6","X7"]);
});

it("allows an independently verified annual filing when a peer has no weekly frame",()=>{
 const byTicker:SecFundamentalsFile['byTicker']={...file.byTicker,X1:{...facts(rows[0].cik),dilutedShares:null}};
 delete byTicker.X4;
 const run=(f:SecFundamentalsFile)=>buildPortfolioEvidence(meta,[rows[0]],sectors,f,now);
 expect(run({...file,byTicker}).valueCandidates?.X1.peers.map(p=>p.symbol)).toEqual(["X2","X3","X4","X6","X7"]);
 const without=["X2","X3","X6","X7"];
 expect(run({...file,byTicker,checks:{X4:{verdict:"likely-error",reasons:["fixture"]}}}).valueCandidates?.X1.peers.map(p=>p.symbol)).toEqual(without);
 expect(run({...file,byTicker:{...byTicker,X4:{...facts(rows[3].cik),otherClass:true}}}).valueCandidates?.X1.peers.map(p=>p.symbol)).toEqual(without);
});

it("offers a price-to-sales comparison for a loss, falling back to book value without sales, never for missing data",()=>{
 const loss=(over:Partial<SecFundamentals>)=>({...file,byTicker:{...file.byTicker,X1:{...facts(rows[0].cik),netIncome:-5,...over}}});
 // Market caps on the same close: X1 400 on sales 200 (2.0); peers X2 200/200 (1.0), X3 400/200 (2.0), X4 600/200 (3.0).
 const sales=buildPortfolioEvidence(meta,[rows[0]],sectors,loss({}),now);
 expect(sales.issuers.X1.value).toBeNull();
 expect(sales.reasons?.X1?.value).toBe("positive-earnings-missing");
 expect(sales.valueAlternatives?.X1).toEqual({basis:"sales",score:100*(0.5+1+1)/5,peers:5,moreExpensiveThan:2});
 const book=buildPortfolioEvidence(meta,[rows[0]],sectors,loss({revenue:0}),now);
 expect(book.valueAlternatives?.X1).toMatchObject({basis:"book",peers:5});
 const nothing=buildPortfolioEvidence(meta,[rows[0]],sectors,loss({revenue:null,equity:-1}),now);
 expect(nothing.valueAlternatives).toBeUndefined();
 // A profitable holding keeps P/E, and other blockers offer nothing.
 expect(buildPortfolioEvidence(meta,[rows[0]],sectors,file,now).valueAlternatives).toBeUndefined();
 expect(buildPortfolioEvidence(meta,[{...rows[0],session:undefined}],sectors,loss({}),now).valueAlternatives).toBeUndefined();
});

it("uses the wider industry group only when the narrow industry has fewer than five priced peers",()=>{
 const cousin=(n:number,close:number)=>({...make(n,close),industry:{sic:"3571",description:"Computers"}});
 const cousins=[cousin(30,12),cousin(31,18),cousin(32,22),cousin(33,28)];
 const wideFile={...file,byTicker:{...file.byTicker,...Object.fromEntries(cousins.map(r=>[r.symbol,facts(r.cik)]))}};
 // Own industry: X2, X3, X4 priced (three). Wider group 357x adds four more.
 const narrow=[rows[0],rows[1],rows[2],rows[3]];
 const r=buildPortfolioEvidence(meta,[rows[0]],new Map([["3572",narrow],["3571",cousins]]),wideFile,now);
 expect(r.issuers.X1.value).not.toBeNull();
 expect(r.valuePeers).toEqual({X1:7});
 expect(r.valueWiderIndustry).toEqual({X1:true});
 // A different group (other first three digits) never counts.
 const far=cousins.map(c=>({...c,industry:{sic:"3661",description:"Phones"}}));
 expect(buildPortfolioEvidence(meta,[rows[0]],new Map([["3572",narrow],["3661",far]]),wideFile,now).issuers.X1.value).toBeNull();
 // Five priced peers in its own industry keep the narrow comparison.
 expect(buildPortfolioEvidence(meta,[rows[0]],new Map([["3572",rows],["3571",cousins]]),wideFile,now).valueWiderIndustry).toBeUndefined();
});

import assert from "node:assert/strict";
import {qualityAt,exitReturn} from "./radar-asof.mjs";
const session="2025-06-30",later="2025-08-04";
const issuer={symbol:"TEST",securityId:"A",cik:"0000000001",shareClass:"A",from:"2020-01-01",through:later};
const facts=["2024-06-30","2024-09-30","2024-12-31","2025-03-31"].map((end,i)=>({
 cik:issuer.cik,concept:"NetIncomeLoss",taxonomy:"us-gaap",unit:"USD",end,start:["2024-04-01","2024-07-01","2024-10-01","2025-01-01"][i],value:1,accession:"0000000001-25-00000"+i,accepted:"2025-05-01T20:00:00Z"}));
const sec={listings:[issuer],facts:[...facts,{...facts[3],value:-10,accepted:"2025-08-01T22:00:00Z",accession:"0000000001-25-000004"}]};
assert.equal(qualityAt(sec,session).TEST.netIncomeTtm,4);
assert.equal(qualityAt(sec,"2025-08-01").TEST.netIncomeTtm,4);
assert.equal(qualityAt(sec,later).TEST.netIncomeTtm,-7);
assert.equal(qualityAt({...sec,listings:[issuer,{...issuer,securityId:"B"}]},later).TEST,undefined);
for(const bad of [{taxonomy:"other"},{accepted:null},{unit:"EUR"},{cik:"2"}]){
 assert.equal(qualityAt({...sec,facts:[{...facts[0],...bad},...facts.slice(1)]},session).TEST?.netIncomeTtm??null,null);
}
for(const [exit,payout,want] of [[undefined,null,null],[0,null,null],[70,null,-.3],[undefined,0,-1],[undefined,25,-.75]]){
 const r=exitReturn(100,exit,payout);
 if(want===null)assert.equal(r,null);else assert.ok(Math.abs(r-want)<1e-12);
}
for(const bad of [{securityId:" "},{shareClass:" "},{cik:"0000000000"}]){
 const invalid={...issuer,...bad};
 assert.equal(qualityAt({listings:[invalid],facts:facts.map(f=>({...f,cik:invalid.cik}))},session).TEST,undefined);
}
assert.equal(qualityAt({...sec,facts:[{...facts[0],accepted:"2025-02-30T20:00:00Z"},...facts.slice(1)]},session).TEST,undefined);
console.log("PASS dated issuer, acceptance, late amendment, taxonomy, gap and terminal payout");

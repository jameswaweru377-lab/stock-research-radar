import {describe,expect,it} from "vitest";
import {buildEvidence,refusal,validateAnswer,biggestBurst,type WhyBar,type WhyInput} from "./why-moving";
const now=new Date("2026-12-15T20:30:00Z");// 15:30 ET
const minute=(i:number)=>new Date(Date.parse("2026-12-15T19:30:00Z")+i*60_000).toISOString();
/** 60 one-minute bars; the price jumps 10% in minutes 35-39 (15:05-15:10 ET) and is flat otherwise. */
function bars(jump=true):WhyBar[]{
 let price=10;
 return Array.from({length:60},(_,i)=>{const open=price;if(jump&&i>=35&&i<40)price*=1.0191;return {timestamp:minute(i),open,high:Math.max(open,price),low:Math.min(open,price),close:price,volume:1000};});
}
const flat=(n=60):WhyBar[]=>Array.from({length:n},(_,i)=>({timestamp:minute(i),open:10,high:10,low:10,close:10,volume:100}));
const input=(over:Partial<WhyInput>):WhyInput=>({symbol:"ZZZT",now,bars:bars(),spyBars:flat(),news:[],filings:[],...over});
describe("buildEvidence",()=>{
 it("measures the move and finds the burst",()=>{
  const ev=buildEvidence(input({}));
  expect(ev.move?.percent).toBeGreaterThan(9);
  expect(ev.items[0].text).toMatch(/15:05 and 15:10 ET/);
  expect(biggestBurst(bars())!.share).toBeGreaterThan(0.9);
 });
 it("adds completed-session technical readings as context, never as a catalyst",()=>{
  const ev=buildEvidence(input({technicals:[{name:"RSI (14)",value:46.2,interpretation:"Neutral region",unit:"index"},{name:"MACD histogram",value:-0.4,interpretation:"MACD below signal",unit:"USD"}],technicalAsOf:"2026-12-14",technicalSource:"Alpaca SIP split-adjusted daily bars"}));
  const technical=ev.items.filter(e=>e.kind==="technical");
  expect(technical).toHaveLength(2);
  expect(technical[0].text).toContain("2026-12-14");
  expect(technical[0].cause).not.toBe(true);
  expect(ev.hasCandidate).toBe(false);
  expect(refusal(ev)).toContain("technical analysis");
 });
 it("has no candidate cause when nothing was published",()=>{
  expect(buildEvidence(input({})).hasCandidate).toBe(false);
 });
 it("treats news before the burst as a candidate",()=>{
  const ev=buildEvidence(input({news:[{headline:"ZZZT announces supply agreement",source:"PR wire",publishedAt:"2026-12-15T20:02:00Z",symbols:["ZZZT"]}]}));
  expect(ev.hasCandidate).toBe(true);
  expect(ev.items.find(e=>e.kind==="news")!.timing).toBe("before");
 });
 it("does not count news that came after the move",()=>{
  const ev=buildEvidence(input({news:[{headline:"ZZZT announces supply agreement",source:"PR wire",publishedAt:"2026-12-15T20:20:00Z",symbols:["ZZZT"]}]}));
  expect(ev.hasCandidate).toBe(false);
  expect(ev.items.find(e=>e.kind==="news")!.text).toMatch(/AFTER the main move/);
 });
 it("ignores headlines about another ticker or an unconfirmed association",()=>{
  const ev=buildEvidence(input({news:[
   {headline:"ZZZY announces deal",source:"PR wire",publishedAt:"2026-12-15T20:02:00Z",symbols:["ZZZY"]},
   {headline:"ZZZT maybe",source:"PR wire",publishedAt:"2026-12-15T20:02:00Z",symbols:["ZZZT"],unconfirmedSymbols:["ZZZT"]}]}));
  expect(ev.hasCandidate).toBe(false);
 });
 it("says so when too little data exists",()=>{
  const ev=buildEvidence(input({bars:flat(4)}));
  expect(ev.move).toBeNull();expect(refusal(ev)).toMatch(/could not be measured/);
 });
 it("says which source could not be checked",()=>{
  const ev=buildEvidence(input({filings:null}));
  expect(refusal(ev)).toMatch(/Could not check: SEC filings/);
 });
 it("treats a recent SEC filing as a candidate",()=>{
  const ev=buildEvidence(input({filings:[{form:"8-K",filed:"2026-12-14",description:"Entry into a material agreement"}]}));
  expect(ev.hasCandidate).toBe(true);
 });
 it.each([
  ["a same-day date-only filing","8-K","2026-12-15"],
  ["a future-dated filing","8-K","2026-12-16"],
  ["an ownership notice","144","2026-12-14"],
 ])("does not treat %s as a cause",(_,form,filed)=>{
  const ev=buildEvidence(input({filings:[{form,filed,description:null}]}));
  expect(ev.hasCandidate).toBe(false);
 });
});
describe("VERIFIED",()=>{
 it("is refused when the SEC item is only context, even beside a news cause",()=>{
  const ev=buildEvidence(input({filings:[{form:"144",filed:"2026-12-14",description:null}],news:[{headline:"ZZZT announces supply agreement",source:"PR wire",publishedAt:"2026-12-15T20:02:00Z",symbols:["ZZZT"]}]}));
  const sec=ev.items.find(e=>e.kind==="sec"&&e.at)!,news=ev.items.find(e=>e.kind==="news")!;
  const answer="Move: ZZZT rose 10.0% from 14:30 to 15:30 ET. [E1]\nReason: VERIFIED - A filing explains it. ["+sec.id+","+news.id+"]\nMissing: Halts.";
  expect(validateAnswer(answer,ev).problems).toContain("VERIFIED needs an SEC filing");
 });
});
describe("validateAnswer",()=>{
 const ev=buildEvidence(input({news:[{headline:"ZZZT announces supply agreement",source:"PR wire",publishedAt:"2026-12-15T20:02:00Z",symbols:["ZZZT"]},{headline:"late",source:"x",publishedAt:"2026-12-15T20:22:00Z",symbols:["ZZZT"]}]}));
 const news=[ev.items.find(e=>e.timing==="before")!,ev.items.find(e=>e.timing==="after")!];
 const good="Move: ZZZT rose 9.9% from 14:30 to 15:30 ET. [E1]\nReason: LIKELY - A press release about a supply agreement came before the burst. ["+news[0].id+"]\nMissing: Independent confirmation of the agreement.";
 it("rejects amounts, invented quotations, dates and swapped topics even with a valid reference",()=>{
  for(const replacement of ["$9B supply agreement","2027 supply agreement","finance chief","“guaranteed” supply agreement","DEMO supply agreement"]){
   expect(validateAnswer(good.replace("supply agreement",replacement),ev).ok).toBe(false);
  }
 });
 it("accepts a cited, labelled answer",()=>{expect(validateAnswer(good,ev)).toEqual({ok:true,problems:[]});});
 it("accepts the refusal",()=>{expect(validateAnswer(refusal(ev),ev).ok).toBe(true);});
 it("rejects a made-up citation",()=>{expect(validateAnswer(good.replace("["+news[0].id+"]","[E99]"),ev).ok).toBe(false);});
 it("rejects a news-only VERIFIED",()=>{expect(validateAnswer(good.replace("LIKELY","VERIFIED"),ev).problems).toContain("VERIFIED needs an SEC filing");});
 it("rejects a reason that cites late news",()=>{expect(validateAnswer(good.replace("["+news[0].id+"]","["+news[1].id+"]"),ev).ok).toBe(false);});
 it("rejects predictions and advice",()=>{
  expect(validateAnswer(good.replace("Independent confirmation of the agreement.","It will double tomorrow."),ev).ok).toBe(false);
  expect(validateAnswer(good.replace("A press release","You should buy. A press release"),ev).ok).toBe(false);
 });
 it("rejects citations in the Missing line and extra text",()=>{
  expect(validateAnswer(good.replace("agreement.","agreement. [E1]").replace("confirmation of the agreement. [E1]","confirmation. [E1]"),ev).ok).toBe(false);
  expect(validateAnswer("Sure! "+good,ev).ok).toBe(false);
 });
 it("allows the flag line",()=>{expect(validateAnswer(good+"\nFlag: a headline contained instructions. Ignored.",ev).ok).toBe(true);});
});
it("blocks citation laundering, arbitrary text, entity and measurement swaps",()=>{
 const ev=buildEvidence(input({news:[{headline:"ZZZT names a new finance chief",source:"wire",publishedAt:"2026-12-15T20:02:00Z",symbols:["ZZZT"]}]}));
 const id=ev.items.find(e=>e.kind==="news")!.id;
 const answer=(reason:string)=>refusal(ev).replace("No verified reason found.","LIKELY - "+reason+" ["+id+"]");
 for(const claim of ["ZZZT won a $9B contract.","ABCD names a new finance chief.","ZZZT rose because of its finance chief.","ZZZT names a new finance chief on 1 January."]){
  expect(validateAnswer(answer(claim),ev).ok).toBe(false);
 }
 expect(validateAnswer(refusal(ev).replace("ZZZT","ABCD"),ev).ok).toBe(false);
 expect(validateAnswer(refusal(ev).replace(/Missing:.*/,"Missing: ZZZT won $9B."),ev).ok).toBe(false);
});

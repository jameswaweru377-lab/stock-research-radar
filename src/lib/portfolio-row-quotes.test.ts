import {describe,expect,it} from "vitest";
import {decodePortfolioMarks,holdingQuoteRowsKey,holdingRowMarketQuote,retainPortfolioRowQuotes} from "./portfolio-row-quotes";
import {summarizeHoldingMarket} from "./portfolio-holdings-market";
import type {Holding} from "./personal-holdings";

const row:Holding={account:"Demo A",label:"FICT",shares:"2",valueCents:77777};
const other:Holding={account:"Demo B",label:"DEMO",shares:"1",valueCents:12345};
const symbols="DEMO,FICT";
const key=holdingQuoteRowsKey([row,other]);
const time=(t:string)=>Date.parse("2026-12-21T"+t+":00Z");
const valid={price:12,asOf:"2026-12-21T14:30:00Z"};

describe("same-session row quote fallback",()=>{
 it("retains the last verified trade through empty or malformed responses and keeps it in totals",()=>{
  const cached=retainPortfolioRowQuotes(undefined,key,symbols,{FICT:valid},time("14:46"));
  const malformed=decodePortfolioMarks({FICT:{price:"90",asOf:valid.asOf},DEMO:null},symbols);
  expect(malformed).toEqual({});
  expect(decodePortfolioMarks([],symbols)).toBeNull();
  const carried=retainPortfolioRowQuotes(cached,key,symbols,malformed??{},time("15:02"));
  expect(holdingRowMarketQuote(row,{},time("15:02"),carried)?.valueCents).toBe(2400);
  expect(holdingRowMarketQuote(row,{},time("15:02"),carried)?.retained).toBe(true);
  expect(holdingRowMarketQuote(other,{},time("15:02"),carried)).toBeNull();
  expect(summarizeHoldingMarket([row,other],{},time("15:02")).marketCents).toBeNull();
  const quote=(r:Holding)=>holdingRowMarketQuote(r,{},time("15:02"),carried);
  expect(summarizeHoldingMarket([row,other],{},time("15:02"),undefined,quote)).toMatchObject({marketCents:2400,priced:1});
 });
 it("replaces a held price only with newer verified evidence",()=>{
  const cached=retainPortfolioRowQuotes(undefined,key,symbols,{FICT:valid},time("14:46"));
  const newer={price:14,asOf:"2026-12-21T14:48:00Z"};
  const updated=retainPortfolioRowQuotes(cached,key,symbols,{FICT:newer},time("15:04"));
  expect(holdingRowMarketQuote(row,{FICT:newer},time("15:04"),updated)).toMatchObject({valueCents:2800,retained:false});
  const older={price:10,asOf:"2026-12-21T14:47:00Z"};
  expect(holdingRowMarketQuote(row,{FICT:older},time("15:05"),updated)).toMatchObject({valueCents:2800,retained:true});
  expect(holdingRowMarketQuote(row,{},time("15:12"),updated)).toMatchObject({valueCents:2800,retained:true});
 });
 it("rejects before-delay, wrong-session, unrequested and invalid marks and never carries on rollover",()=>{
  expect(retainPortfolioRowQuotes(undefined,key,symbols,{
    TEST:valid,FICT:{price:8,asOf:"2026-12-21T14:40:00Z"},DEMO:{price:-12,asOf:valid.asOf},
  },time("14:46"))).toBeUndefined();
  const cached=retainPortfolioRowQuotes(undefined,key,symbols,{FICT:valid},time("14:46"));
  expect(retainPortfolioRowQuotes(cached,key,symbols,{},time("21:15"))).toBeUndefined();
  expect(holdingRowMarketQuote(row,{},Date.parse("2026-12-22T14:46:00Z"),cached)).toBeNull();
  const changed=holdingQuoteRowsKey([{...row,shares:"3"},other]);
  expect(retainPortfolioRowQuotes(cached,changed,symbols,{},time("14:48"))).toBeUndefined();
 });
});

describe("a holding missing from a refresh",()=>{
 const completed={session:"2026-12-18",changes:{},closes:{FICT:{close:11,previousClose:10},DEMO:{close:30,previousClose:29}},source:"test",adjustmentMethod:"split" as const};
 it("keeps the total steady when one holding's price is missing from the next refresh",()=>{
  const first={FICT:{price:12,previousClose:10,asOf:"2026-12-21T14:30:00Z"},DEMO:{price:31,previousClose:30,asOf:"2026-12-21T14:30:00Z"}};
  const cached=retainPortfolioRowQuotes(undefined,key,symbols,first,time("14:46"));
  const total=(marks:typeof first|Partial<typeof first>,now:number,cache=cached)=>
    summarizeHoldingMarket([row,other],marks,now,completed,r=>holdingRowMarketQuote(r,marks,now,cache,completed));
  const before=total(first,time("14:46"));
  expect(before).toMatchObject({marketCents:5500,dailyCents:500,priced:2});
  const partial={DEMO:first.DEMO};
  const carried=retainPortfolioRowQuotes(cached,key,symbols,partial,time("14:47"));
  expect(total(partial,time("14:47"),carried)).toMatchObject({marketCents:5500,dailyCents:500,priced:2});
  expect(total({},time("14:48"),retainPortfolioRowQuotes(carried,key,symbols,{},time("14:48")))).toMatchObject({marketCents:5500,priced:2});
 });
 it("keeps a quiet stock's last trade of the session long after it traded",()=>{
  const quiet={FICT:{price:12,previousClose:10,asOf:"2026-12-21T14:31:00Z"}};
  expect(holdingRowMarketQuote(row,quiet,time("16:45"),undefined,completed)).toMatchObject({valueCents:2400,retained:false});
 });
 it("holds the previous close for a holding not traded yet today, without adding a move",()=>{
  const traded={DEMO:{price:31,previousClose:30,asOf:"2026-12-21T14:31:00Z"}};
  const now=time("14:50");
  expect(holdingRowMarketQuote(row,traded,now,undefined,completed)).toMatchObject({valueCents:2200,heldClose:"2026-12-18"});
  expect(summarizeHoldingMarket([row,other],traded,now,completed,r=>holdingRowMarketQuote(r,traded,now,undefined,completed)))
    .toMatchObject({marketCents:5300,dailyCents:100,priced:2,compared:1,asOf:"2026-12-21T14:31:00Z",closeSession:null});
 });
});

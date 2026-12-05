import {describe,it,expect} from "vitest";
import {createPortfolio,approveOrder,proposeOrder} from "../paper-portfolio";
import {prepareQuotedPaperOrder,confirmQuotedPaperOrder,quotedPaperEquity,maximumQuotedPurchase} from "./quoted-paper-order";
const at="2026-11-30T16:42:00.000Z";
const now=new Date(at);
const quote={price:66.55,previousClose:67.62,changePercent:-1.58237,asOf:"2026-11-30T16:40:22Z",previousCloseAsOf:"2026-11-27T05:00:00Z",feed:"iex" as const,session:"regular" as const,priceKind:"last-trade" as const,status:"current" as const};
const init=createPortfolio(13000000,at);
if(!init.ok)throw Error(init.error);
describe("paper order from market quote",()=>{
 it("uses an observed current quote, known sector and whole quantity, with no user-supplied price",()=>{
   const p=prepareQuotedPaperOrder(init.value,"EXEL","buy","2",quote,now);
   expect(p.ok).toBe(true);
   if(!p.ok)throw Error(p.error);
   expect(p.value.order).toMatchObject({symbol:"EXEL",quantity:2,priceCents:6655,sector:"Healthcare",feeCents:0});
   expect(init.value.events).toHaveLength(1);
   const result=confirmQuotedPaperOrder(init.value,p.value,quote,now);
   expect(result.ok).toBe(true);
   if(result.ok)expect(result.value.cashCents).toBe(13000000-13310);
 });
 it("rejects stale/changed prices and keeps existing risk checks",()=>{
   expect(prepareQuotedPaperOrder(init.value,"EXEL","buy","2",{...quote,asOf:"2026-11-27T16:40:00Z"},now).ok).toBe(false);
   expect(prepareQuotedPaperOrder(init.value,"EXEL","buy","10000",quote,now).ok).toBe(false);
   expect(prepareQuotedPaperOrder(init.value,"EXEL","sell","1",quote,now).ok).toBe(false);
   const p=prepareQuotedPaperOrder(init.value,"EXEL","buy","2",quote,now);
   if(!p.ok)throw Error(p.error);
   expect(confirmQuotedPaperOrder(init.value,p.value,{...quote,price:67},now).ok).toBe(false);
   expect(confirmQuotedPaperOrder(init.value,p.value,undefined,now).ok).toBe(false);
 });
 it("uses only complete current quotes for current paper equity estimates",()=>{
   const p=proposeOrder(init.value,{side:"buy",symbol:"EXEL",quantity:2,priceCents:6500,sector:"Healthcare",feeCents:0});
   if(!p.ok)throw Error(p.error);
   const fill=approveOrder(init.value,p.value,at);
   if(!fill.ok)throw Error(fill.error);
   expect(quotedPaperEquity(fill.value,{},now)).toBeNull();
   expect(quotedPaperEquity(fill.value,{EXEL:quote},now)).toBe(13000310);
 });
});

it("allows a held position to be sold by quote without mutating the original ledger",()=>{
 const p=prepareQuotedPaperOrder(init.value,"EXEL","buy","2",quote,now);
 if(!p.ok)throw Error(p.error);
 const fill=confirmQuotedPaperOrder(init.value,p.value,quote,now);
 if(!fill.ok)throw Error(fill.error);
 const sell=prepareQuotedPaperOrder(fill.value,"EXEL","sell","1",quote,now);
 if(!sell.ok)throw Error(sell.error);
 const result=confirmQuotedPaperOrder(fill.value,sell.value,quote,now);
 expect(result.ok).toBe(true);
 if(result.ok)expect(result.value.positions[0].quantity).toBe(1);
 expect(fill.value.positions[0].quantity).toBe(2);
});

it("allows a fractional Apple simulation when one whole share exceeds the configured limit",()=>{
 const start=createPortfolio(100000,at);
 if(!start.ok)throw Error(start.error);
 const apple={...quote,price:350,previousClose:355};
 expect(prepareQuotedPaperOrder(start.value,"AAPL","buy","1",apple,now).ok).toBe(false);
 const p=prepareQuotedPaperOrder(start.value,"AAPL","buy","0.4",apple,now);
 expect(p.ok).toBe(true);
 if(!p.ok)throw Error(p.error);
 expect(p.value.grossCents).toBe(14000);
 const fill=confirmQuotedPaperOrder(start.value,p.value,apple,now);
 expect(fill.ok).toBe(true);
 if(!fill.ok)throw Error(fill.error);
 expect(fill.value.positions[0].quantity).toBe(0.4);
 expect(quotedPaperEquity(fill.value,{AAPL:apple},now)).toBe(100000);
});
it("finds the highest allowed fractional quantity without relaxing position limits",()=>{
 const start=createPortfolio(100000,at);
 if(!start.ok)throw Error(start.error);
 const apple={...quote,price:350,previousClose:355};
 expect(maximumQuotedPurchase(start.value,"AAPL",apple,now)).toBe(0.4285);
 expect(prepareQuotedPaperOrder(start.value,"AAPL","buy","0.4286",apple,now).ok).toBe(false);
 expect(maximumQuotedPurchase(start.value,"AAPL",undefined,now)).toBeNull();
});

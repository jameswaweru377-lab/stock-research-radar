import {expect,it} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {createPortfolio} from "@/lib/paper-portfolio";
import {eventLabel,usePaperManualLedger} from "./use-paper-manual-ledger";

it("retains the manual simulated order, mark, kill-switch and ledger controls",()=>{
 function ManualController(){
  const ledger=usePaperManualLedger(null,()=>{});
  const actions=[ledger.startLedger,ledger.changeDraft,ledger.reviewOrder,ledger.confirmOrder,ledger.toggleKill,ledger.submitMark,ledger.setMarkSymbol,ledger.setVisibleEvents];
  return <output>{actions.every(action=>typeof action==="function")?"available":"missing"}:{ledger.startingCash}:{ledger.visibleEvents}:{ledger.draft.side}</output>;
 }
 expect(renderToStaticMarkup(<ManualController/>)).toBe("<output>available:1000.00:10:buy</output>");
});

it("retains the hypothetical ledger event labels",()=>{
 const start=createPortfolio(100000,"2026-12-21T12:00:00.000Z");
 if(!start.ok)throw Error(start.error);
 const usd=(cents:number)=>"$"+(cents/100).toFixed(2);
 expect(eventLabel(start.value.events[0],usd)).toEqual(["Ledger initialized","$1000.00 virtual cash"]);
 const balances={at:"2026-12-21T12:01:00.000Z",cashAfterCents:90000,equityAfterCents:100000};
 expect(eventLabel({...balances,kind:"kill",enabled:true},usd)[0]).toBe("Kill switch activated");
 expect(eventLabel({...balances,kind:"mark",symbol:"NVDA",priceCents:10000},usd)).toEqual(["Hypothetical mark · NVDA","$100.00 per share"]);
 expect(eventLabel({...balances,kind:"fill",order:{symbol:"NVDA",side:"buy",sector:"Technology",quantity:1,priceCents:10000,feeCents:0}},usd)).toEqual(["Simulated buy · NVDA","1 shares at $100.00 · fee $0.00"]);
});

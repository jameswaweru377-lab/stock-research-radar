import {describe,expect,it} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {createPortfolio} from "@/lib/paper-portfolio";
import {PaperAllocation,PaperRecentTrades} from "./paper-portfolio-views";
import {usePaperLedger} from "./use-paper-ledger";

function LedgerStatus(){return <span>{usePaperLedger().status}</span>;}

describe("paper portfolio modular views",()=>{
 it("keeps browser-only ledger loading state on the server",()=>{
  expect(renderToStaticMarkup(<LedgerStatus/>)).toBe("<span>loading</span>");
 });
 it("retains the cash-only allocation and first-trade control",()=>{
  const result=createPortfolio(100_000,"2026-12-18T15:00:00Z");
  if(!result.ok)throw new Error(result.error);
  const html=renderToStaticMarkup(<PaperAllocation portfolio={result.value} shares={[]} cashPercent={100} companies={{}} named={symbol=>symbol} usd={cents=>"$"+(cents/100).toFixed(2)} openOrder={()=>{}}/>);
  expect(html).toContain("100%");
  expect(html).toContain("$1000.00");
  expect(html).toContain("Your first company goes here");
 });
 it("keeps the empty recent-trades state",()=>{
  expect(renderToStaticMarkup(<PaperRecentTrades trades={[]} costs={null} wins={0} finished={0} named={symbol=>symbol} usd={cents=>String(cents)}/>)).toContain("No trades yet.");
 });
});

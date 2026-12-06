import {describe,it,expect} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {ChartPaperLedger,ChartPaperLedgerContent} from "./chart-paper-ledger";
import {createPortfolio} from "../lib/paper-portfolio";
describe("compact paper ledger",()=>{
 it("shows explicit loading, empty and invalid states",()=>{
 expect(renderToStaticMarkup(<ChartPaperLedger/>)).toContain("Loading local ledger");
 expect(renderToStaticMarkup(<ChartPaperLedgerContent reading={{status:"empty"}}/>)).toContain("No paper portfolio yet");
 expect(renderToStaticMarkup(<ChartPaperLedgerContent reading={{status:"invalid"}}/>)).toContain("No data was changed");
 });
 it("shows the validated local ledger and does not expose order controls",()=>{
 const created=createPortfolio(1000000,"2026-12-04T12:00:00Z");if(!created.ok)throw Error(created.error);
 const html=renderToStaticMarkup(<ChartPaperLedgerContent reading={{status:"ready",portfolio:created.value}}/>);
 expect(html).toContain("$10,000.00");expect(html).toContain("Ledger initialized");expect(html).toContain("recorded ledger marks, not live quotes");expect(html).toContain('href="/portfolio"');expect(html).not.toContain("<form");expect(html).not.toMatch(/\b(?:BUY|SELL)\b/);
 });
});

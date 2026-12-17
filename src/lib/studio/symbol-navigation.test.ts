import ts from "typescript";
import {readdirSync,readFileSync} from "node:fs";
import {join} from "node:path";
import {describe,expect,it} from "vitest";
import {cryptoOverviewHref,cryptoChartHref} from "../market/crypto-market";

function sourceFiles(dir:string):string[]{
 return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?sourceFiles(join(dir,entry.name)): /\.tsx?$/.test(entry.name)&&! /\.(test|spec|d)\.tsx?$/.test(entry.name)?[join(dir,entry.name)]:[]);
}
/** Audit actual JSX targets, link objects and router transitions across all source files.
 * This inventory intentionally includes the legacy redirect and the full-chart exceptions.
 * A new link or a changed destination must be reviewed and added here. */
function linkInventory(){
 const result:Record<string,string[]>={};
 for(const path of sourceFiles("src")){
  const file=ts.createSourceFile(path,readFileSync(path,"utf8"),ts.ScriptTarget.Latest,true);
  const targets:string[]=[];
  function check(node:ts.Node){
   let value:string|undefined;
   if(ts.isJsxAttribute(node)&&["href","fullHref"].includes(node.name.getText(file)))value=node.initializer?.getText(file);
   else if(ts.isPropertyAssignment(node)&&node.name.getText(file)==="href")value=node.initializer.getText(file);
   else if(ts.isCallExpression(node)&&["redirect","router.push","router.replace"].includes(node.expression.getText(file)))value=node.arguments[0]?.getText(file);
   if(value){
    const routes=[...value.matchAll(/\/(?:chart\/crypto|stocks|chart|crypto|discover)\//g)].map(match=>match[0]);
    if(value.includes("cryptoChartHref("))routes.push("/chart/crypto/");
    if(value.includes("cryptoOverviewHref("))routes.push("/crypto/");
    targets.push(...routes);
   }
   ts.forEachChild(node,check);
  }
  check(file);if(targets.length)result[path]=targets.sort();
 }
 return result;
}
describe("every symbol link and reviewed chart exception",()=>{
 it("routes every stock and crypto link to its expected surface",()=>{
  // Chart-only paths are the explicit Full chart actions, the workspace symbol
  // switchers, the optional Markets chart icon, and the labelled Charts navigation.
  expect(linkInventory()).toEqual(
{
  "src/app/discover/[symbol]/page.tsx": [
    "/stocks/"
  ],
  "src/app/market-analysis/page.tsx": [
    "/stocks/"
  ],
  "src/app/market-analysis/session-tabs.tsx": [
    "/stocks/"
  ],
  "src/app/ranked/page.tsx": [
    "/stocks/",
    "/stocks/",
    "/stocks/"
  ],
  "src/app/screener/page.tsx": [
    "/stocks/"
  ],
  "src/components/calendar-month.tsx": [
    "/stocks/"
  ],
  "src/components/chart-paper-ledger.tsx": [
    "/stocks/"
  ],
  "src/components/chart-price-alerts.tsx": [
    "/crypto/",
    "/stocks/"
  ],
  "src/components/chart-reference-header.tsx": [
    "/stocks/"
  ],
  "src/components/chart-research-panel.tsx": [
    "/chart/"
  ],
  "src/components/chart-symbol-panel.tsx": [
    "/chart/",
    "/chart/",
    "/chart/crypto/"
  ],
  "src/components/confirmed-risk-observations.tsx": [
    "/stocks/"
  ],
  "src/components/crypto-coins.tsx": [
    "/chart/crypto/",
    "/crypto/",
    "/crypto/"
  ],
  "src/components/crypto-symbol-overview.tsx": [
    "/chart/crypto/",
    "/chart/crypto/"
  ],
  "src/components/discovery.tsx": [
    "/stocks/",
    "/stocks/"
  ],
  "src/components/earnings-calendar.tsx": [
    "/stocks/",
    "/stocks/",
    "/stocks/",
    "/stocks/"
  ],
  "src/components/market-discovery.tsx": [
    "/stocks/"
  ],
  "src/components/market-heatmap.tsx": [
    "/stocks/",
    "/stocks/"
  ],
  "src/components/market-listings.tsx": [
    "/chart/",
    "/stocks/"
  ],
  "src/components/market-map.tsx": [
    "/stocks/"
  ],
  "src/components/market-movers.tsx": [
    "/stocks/"
  ],
  "src/components/markets-reference-benchmarks.tsx": [
    "/stocks/"
  ],
  "src/components/momentum-leaders.tsx": [
    "/stocks/"
  ],
  "src/components/mover-reference-workspace.tsx": [
    "/chart/",
    "/chart/",
    "/stocks/",
    "/stocks/"
  ],
  "src/components/news-monitor.tsx": [
    "/stocks/",
    "/stocks/"
  ],
  "src/components/overview-market.tsx": [
    "/stocks/"
  ],
  "src/components/overview-reference.tsx": [
    "/stocks/",
    "/stocks/",
    "/stocks/",
    "/stocks/",
    "/stocks/"
  ],
  "src/components/paper-momentum-monitor.tsx": [
    "/stocks/",
    "/stocks/"
  ],
  "src/components/paper-portfolio.tsx": [
    "/stocks/"
  ],
  "src/components/paper-results.tsx": [
    "/stocks/"
  ],
  "src/components/radar-price-chart.tsx": [
    "/crypto/",
    "/stocks/"
  ],
  "src/components/ranked-compare.tsx": [
    "/stocks/"
  ],
  "src/components/ranked-etfs.tsx": [
    "/stocks/"
  ],
  "src/components/ranked-sidebar.tsx": [
    "/chart/"
  ],
  "src/components/research-board.tsx": [
    "/stocks/"
  ],
  "src/components/research-evidence-table.tsx": [
    "/stocks/",
    "/stocks/"
  ],
  "src/components/research-reports.tsx": [
    "/stocks/",
    "/stocks/"
  ],
  "src/components/site-shell.tsx": [
    "/chart/"
  ],
  "src/components/steady-movers.tsx": [
    "/stocks/"
  ],
  "src/components/stock-cards.tsx": [
    "/stocks/",
    "/stocks/"
  ],
  "src/components/stock-table.tsx": [
    "/stocks/"
  ],
  "src/components/strong-but-down.tsx": [
    "/stocks/"
  ],
  "src/components/stock-tile.tsx": [
    "/stocks/"
  ],
  "src/components/studio-dashboard.tsx": [
    "/stocks/",
    "/stocks/",
    "/stocks/",
    "/stocks/",
    "/stocks/",
    "/stocks/",
    "/stocks/"
  ],
  "src/components/symbol-overview.tsx": [
    "/chart/",
    "/stocks/"
  ],
  "src/components/top-story-card.tsx": [
    "/stocks/"
  ],
  "src/components/watchlist-panel.tsx": [
    "/chart/",
    "/stocks/"
  ],
  "src/lib/studio/research-alerts.ts": [
    "/stocks/",
    "/stocks/"
  ]
}
  );
 });
 it("keeps crypto pairs separate, with stable URL-safe pair paths",()=>{
  expect(cryptoOverviewHref("BTC/USD")).toBe("/crypto/BTC-USD");
  expect(cryptoChartHref("BTC/USD")).toBe("/chart/crypto/BTC-USD");
 });
});

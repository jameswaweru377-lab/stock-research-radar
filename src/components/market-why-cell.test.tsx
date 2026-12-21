import {expect,it} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {ExtendedListings} from "../app/market-analysis/session-tabs";
import {fact,type SessionFacts} from "../lib/facts";
import type {ExtendedPage} from "../lib/market/extended-listings";
import {MarketListingsView} from "./market-listings";

const stamp="2026-12-18T15:00:00Z";
const empty:SessionFacts={
 change:fact(null,"percent","fixture",stamp), volume:fact(null,"shares","fixture",stamp),
 relativeVolume:fact(null,"multiple","fixture",stamp),
 normalDayVolume:fact(null,"percent of normal day","fixture",stamp),
 dollarVolume:fact(null,"USD","fixture",stamp),
 news:{...fact(0,"stories","fixture",stamp),links:[]},
};
const facts:SessionFacts={...empty,
 news:{...fact(1,"stories","fixture",stamp),links:[{title:"Example issuer announces an expanded agreement",url:"https://example.com/related-headline"}]},
 risk:{checkedAt:stamp,source:"SEC EDGAR",recent:[
  {label:"Agreement",form:"8-K",date:"2026-12-18",items:["1.01"],url:"https://www.sec.gov/Archives/example"},
 ],shareSale:null,delisting:null,lossMaking:null,lossYear:null,reverseSplit:null},
};
const rows=[
 {symbol:"TEST",name:"Fixture issuer",exchange:"Nasdaq",facts},
 {symbol:"NONE",name:"Fixture with no evidence",exchange:"NYSE",facts:empty},
];
function assertWhyColumns(html:string,needle:RegExp){
 const cells=[...html.matchAll(needle)].map(match=>match[1]);
 expect(cells).toHaveLength(2);
 const [available,emptyCell]=cells;
 const trigger=available.match(/<button[^>]+aria-label="Check why TEST"[^>]+popoverTarget="([^"]+)"[^>]*>Check<\/button>/);
 expect(trigger).not.toBeNull();
 const id=trigger![1];
 expect(available).toContain('id="'+id+'" popover="auto"');
 expect(available).toContain('popoverTargetAction="hide"');
 expect(available).toContain('href="https://www.sec.gov/Archives/example"');
 expect(available).toContain("8-K");
 expect(available).toContain('href="https://example.com/related-headline"');
 expect(available).toContain("Example issuer announces an expanded agreement");
 expect(emptyCell).toBe("—");
 expect(html).not.toContain("No reason found");
}

it("shows one Check button for evidence, and a bare dash for no evidence, in regular Markets",()=>{
 const html=renderToStaticMarkup(<MarketListingsView rows={rows} page={1} pages={1} total={2} query="" quotes={{}}/>);
 assertWhyColumns(html,/<td class="markets-why">([\s\S]*?)<\/td>/g);
});
it.each(["pre-market","after-hours","overnight"] as const)("keeps the Why column equally compact in %s",phase=>{
 const extended:ExtendedPage={version:1,phase,session:"2026-12-18",source:"fixture",asOf:stamp,retrievedAt:stamp,
  symbolsWithTrades:2,total:2,coverage:1,status:"ok",page:1,pages:1,matches:2,
  rows:rows.map(row=>({...row,price:17,high:18,low:16,volume:1000,dollarVolume:17000,trades:28,firstBar:stamp,lastBar:stamp,regularClose:16,change:6.25,gap:6.25})),
 };
 const html=renderToStaticMarkup(<ExtendedListings data={extended} phase={phase} raw={{}} pageSize={30}/>);
 assertWhyColumns(html,/<td data-label="Why"[^>]*>([\s\S]*?)<\/td>/g);
});

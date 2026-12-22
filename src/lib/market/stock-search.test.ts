import {describe,expect,it} from "vitest";
import {parseStockSearch,resolveStockSearch} from "./stock-search";
const row=(symbol:string,name:string,exchange="Nasdaq")=>({symbol,name,exchange});
describe("global stock search",()=>{
 it("accepts one-letter tickers and names, rejects malformed input",()=>{
  expect(parseStockSearch(" t ")).toBe("t");
  expect(parseStockSearch("  NVIDIA   Corporation ")).toBe("NVIDIA Corporation");
  for(const query of ["","  ","!!","A\nB","A".repeat(81)])expect(parseStockSearch(query)).toBeNull();
 });
 it("opens an exact ticker even if other symbols start with it",()=>{
  expect(resolveStockSearch("nvda",[row("NVDAA","Synthetic prefix match"),row("NVDA","NVIDIA Corporation")],2)).toMatchObject({directSymbol:"NVDA",results:[row("NVDA","NVIDIA Corporation"),row("NVDAA","Synthetic prefix match")]});
 });
 it("opens the unique exact company name, not a leveraged fund",()=>{
  expect(resolveStockSearch("Nvidia",[row("NVDL","NVIDIA 2X ETF"),row("NVDA","NVIDIA Corporation - Common Stock")],2).directSymbol).toBe("NVDA");
 });
 it("requires selection for ambiguous share classes, prefix matches, and incomplete results",()=>{
  expect(resolveStockSearch("Alphabet",[row("GOOG","Alphabet Inc. - Class C Capital Stock"),row("GOOGL","Alphabet Inc. - Class A Common Stock")],2).directSymbol).toBeNull();
  expect(resolveStockSearch("micro",[row("MSFT","Microsoft Corporation"),row("MU","Micron Technology Inc.")],2).directSymbol).toBeNull();
  expect(resolveStockSearch("Nvidia",[row("NVDA","NVIDIA Corporation")],40).directSymbol).toBeNull();
 });
 it("never navigates to unverified, unrelated or unsafe stock symbols",()=>{
  expect(resolveStockSearch("missing",[row("AAA","Other company","MISSING"),row("BAD/../X","Missing")],2)).toEqual({results:[],directSymbol:null});
  expect(resolveStockSearch("F",[row("F","Ford Motor Co.")],1).directSymbol).toBe("F");
 });
});

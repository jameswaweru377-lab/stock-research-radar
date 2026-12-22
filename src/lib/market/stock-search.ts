import {shortCompanyName} from "./company-name";

export type StockSearchRow={symbol:string;name:string;exchange:string};
export type StockSearchResult={results:StockSearchRow[];directSymbol:string|null};
export const validStockSearchSymbol=(symbol:unknown):symbol is string=>typeof symbol==="string"&&/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol);
export function parseStockSearch(value:string|null){
 if(value===null||value.length>82||/[\u0000-\u001f\u007f]/.test(value))return null;
 const query=value.trim().replace(/\s+/g," ");
 return query.length>0&&query.length<=80&&/[\p{L}\p{N}]/u.test(query)?query:null;
}
const normalize=(s:string)=>s.trim().replace(/\s+/g," ").toLocaleUpperCase("en-US");
/** The listings service already bounds the page. Recheck ticker/name relevance
 * because its directory search also includes exchange names. Never guess a ticker. */
export function resolveStockSearch(query:string,rows:readonly StockSearchRow[],matches:number):StockSearchResult{
 const needle=normalize(query);
 const valid=rows.filter(row=>validStockSearchSymbol(row.symbol)&&typeof row.name==="string"&&row.name.trim()&&typeof row.exchange==="string");
 const unique=[...new Map(valid.map(row=>[row.symbol,{symbol:row.symbol,name:row.name,exchange:row.exchange}])).values()];
 const rank=(row:StockSearchRow)=>{
  const name=normalize(row.name),short=normalize(shortCompanyName(row.name));
  return row.symbol===needle?0:name===needle||short===needle?1:row.symbol.startsWith(needle)?2:name.startsWith(needle)?3:row.symbol.includes(needle)?4:name.includes(needle)?5:6;
 };
 const results=unique.filter(row=>rank(row)<6).sort((a,b)=>rank(a)-rank(b));
 const exact=results.filter(row=>rank(row)===0),names=results.filter(row=>rank(row)===1);
 // Ticker identifies a canonical listing; a company name can refer to multiple classes.
 const complete=Number.isSafeInteger(matches)&&matches<=rows.length;
 const directSymbol=exact.length===1?exact[0].symbol:complete&&names.length===1?names[0].symbol:
 complete&&results.length===1?results[0].symbol:null;
 return {results:results.slice(0,12),directSymbol};
}

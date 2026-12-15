import type {SessionFacts} from "../facts";
/** Cheap, rules-only "is there anything that could explain this stock?" tag. No AI, no per-stock price download. */
export type ScanItem={headline:string;source:string;publishedAt:string;symbols:string[];unconfirmedSymbols?:string[]};
export type ScanTag={symbol:string;kind:"sec"|"news"|"none"|"unknown";label:string;detail:string;at:string|null};
export const FIXED_BIG_NAMES=["NVDA","AAPL","MSFT","GOOGL","AMZN","META","TSLA"] as const;
const DAY=24*3600_000;
const clean=(s:string,max:number)=>s.replace(/[\u0000-\u001f]+/g," ").replace(/\s+/g," ").trim().slice(0,max);
const sym=/^[A-Z][A-Z0-9.-]{0,9}$/;
export function classifyScan(symbol:string,facts:SessionFacts|undefined,news:readonly ScanItem[]|null,now:Date):ScanTag{
 const filing=facts?.risk?.recent?.[0];
 if(filing)return {symbol,kind:"sec",label:filing.form||"SEC",detail:"SEC filing "+filing.form+" dated "+filing.date+(filing.label?": "+clean(filing.label,100):""),at:filing.date};
 const own=(news??[]).filter(n=>n.symbols.includes(symbol)&&!n.unconfirmedSymbols?.includes(symbol)&&Number.isFinite(Date.parse(n.publishedAt))&&now.valueOf()-Date.parse(n.publishedAt)<=DAY&&Date.parse(n.publishedAt)<=now.valueOf()).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
 if(own.length)return {symbol,kind:"news",label:"News",detail:clean(own[0].headline,160)+" ("+clean(own[0].source,40)+", "+own[0].publishedAt.slice(0,16).replace("T"," ")+" UTC)"+(own.length>1?" +"+(own.length-1)+" more":""),at:own[0].publishedAt};
 if(news!==null||facts?.risk||facts?.news)return {symbol,kind:"none",label:"None",detail:"No SEC filing and no news about this ticker in the last 24 hours.",at:null};
 return {symbol,kind:"unknown",label:"—",detail:"Not checked: the news feed could not be read.",at:null};
}
/** Pool order: your watchlist, the fixed big names, Ranked top, then whatever the page shows. Capped, deduplicated. */
export function scanPool(parts:{watchlist?:readonly string[];ranked?:readonly string[];shown?:readonly string[]},cap=80):string[]{
 const out:string[]=[];
 for(const s of [...(parts.watchlist??[]),...FIXED_BIG_NAMES,...(parts.ranked??[]),...(parts.shown??[])])if(sym.test(s)&&!out.includes(s))out.push(s);
 return out.slice(0,cap);
}
export const candidateCount=(tags:readonly ScanTag[])=>tags.filter(t=>t.kind==="news"||t.kind==="sec").length;

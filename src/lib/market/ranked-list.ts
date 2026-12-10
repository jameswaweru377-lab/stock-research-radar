import type {QualityListRow} from "./listing-snapshot.server";

export const RANKED_PAGE_SIZE=50;
export type RankedSort="score"|"change"|"price"|"profit"|"shares"|"trend"|"symbol";
export type RankedQuery={q:string;industry:string;min:number;sort:RankedSort;dir:"asc"|"desc";page:number};
const sorts:readonly RankedSort[]=["score","change","price","profit","shares","trend","symbol"];
const one=(v:string|string[]|undefined)=>Array.isArray(v)?v[0]:v;

export function parseRankedQuery(raw:Record<string,string|string[]|undefined>):RankedQuery{
 const sort=one(raw.sort);const min=Number(one(raw.min));const page=Number(one(raw.page));
 return {q:(one(raw.q)??"").slice(0,40).trim(),industry:(one(raw.industry)??"").slice(0,80),min:[0,50,70,80,90].includes(min)?min:0,
  sort:sorts.includes(sort as RankedSort)?sort as RankedSort:"score",dir:one(raw.dir)==="asc"?"asc":"desc",page:Number.isInteger(page)&&page>0&&page<10000?page:1};
}

/** Profit = average of gross and operating profitability ranks (within industry). */
export const profitRank=(r:QualityListRow)=>{const v=[r.signals.gross_profitability,r.signals.operating_profitability].filter((x):x is number=>typeof x==="number");return v.length?v.reduce((a,b)=>a+b,0)/v.length:null;};
const value=(r:QualityListRow,sort:RankedSort):number|string|null=>sort==="score"?r.score:sort==="change"?r.change:sort==="price"?r.price:sort==="profit"?profitRank(r):sort==="shares"?r.signals.share_growth??null:sort==="trend"?r.signals.industry_momentum??null:r.symbol;

/** Filter, sort and page; the overall position (#) always comes from the quality rank. */
export function rankedPage(rows:QualityListRow[],q:RankedQuery){
 const position=new Map(rows.map((r,i)=>[r.symbol,i+1]));
 const needle=q.q.toLowerCase();
 const matched=rows.filter(r=>r.score>=q.min&&(!q.industry||r.industry===q.industry)&&(!needle||r.symbol.toLowerCase().startsWith(needle)||r.name.toLowerCase().includes(needle)));
 const sign=q.dir==="asc"?1:-1;
 const sorted=[...matched].sort((a,b)=>{const x=value(a,q.sort),y=value(b,q.sort);if(x==null)return y==null?0:1;if(y==null)return -1;
  const d=typeof x==="string"?x.localeCompare(String(y)):x-(y as number);return sign*d||(position.get(a.symbol)!-position.get(b.symbol)!);});
 const pages=Math.max(1,Math.ceil(sorted.length/RANKED_PAGE_SIZE)),page=Math.min(q.page,pages);
 return {rows:sorted.slice((page-1)*RANKED_PAGE_SIZE,page*RANKED_PAGE_SIZE).map(r=>({...r,position:position.get(r.symbol)!})),matches:matched.length,page,pages,
  industries:[...new Set(rows.map(r=>r.industry))].sort()};
}

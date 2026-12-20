import type {QualityListRow} from "./listing-snapshot.server";
import {sinceFlags} from "./ewom-since";

export const RANKED_PAGE_SIZE=50;
export type RankedSort="score"|"change"|"price"|"profit"|"growth"|"pe"|"trend"|"shares"|"symbol"|"since";
/** all: also show ranked companies too small for the list. */
export type RankedQuery={q:string;industry:string;min:number;sort:RankedSort;dir:"asc"|"desc";page:number;flagged:boolean;all:boolean};
const sorts:readonly RankedSort[]=["score","change","price","profit","growth","pe","trend","shares","symbol","since"];
const one=(v:string|string[]|undefined)=>Array.isArray(v)?v[0]:v;

export function parseRankedQuery(raw:Record<string,string|string[]|undefined>):RankedQuery{
 const sort=one(raw.sort);const min=Number(one(raw.min));const page=Number(one(raw.page));
 return {q:(one(raw.q)??"").slice(0,40).trim(),industry:(one(raw.industry)??"").slice(0,80),min:[0,50,70,80,90].includes(min)?min:0,
  sort:sorts.includes(sort as RankedSort)?sort as RankedSort:"score",dir:one(raw.dir)==="asc"?"asc":"desc",page:Number.isInteger(page)&&page>0&&page<10000?page:1,flagged:one(raw.flagged)==="1",all:one(raw.all)==="1"};
}

const value=(r:QualityListRow,sort:RankedSort):number|string|null=>sort==="score"?r.score:sort==="change"?r.change:sort==="price"?r.price
 :sort==="profit"?r.signals.profitability??null:sort==="growth"?r.raw?.revenue_growth??null:sort==="pe"?r.raw?.pe??null
 :sort==="trend"?r.raw?.trend_12_1??null:sort==="shares"?r.signals.shares??null:sort==="since"?r.since?.change??null:r.symbol;

/** Filter, sort and page; the overall position (#) always comes from the list order (listed companies first). */
export function rankedPage(rows:QualityListRow[],q:RankedQuery){
 const position=new Map(rows.map((r,i)=>[r.symbol,i+1]));
 const needle=q.q.toLowerCase();
 const matched=rows.filter(r=>(q.all||r.listed!==false)&&(!q.flagged||sinceFlags(r.since).length>0)&&r.score>=q.min&&(!q.industry||r.industry===q.industry)&&(!needle||r.symbol.toLowerCase().startsWith(needle)||r.name.toLowerCase().includes(needle)));
 const sign=q.dir==="asc"?1:-1;
 // "score" sorts by rank (list order), so the # column reads 1, 2, 3 even where the industry cap moved a company down.
 const rank=(r:QualityListRow)=>q.sort==="score"?-position.get(r.symbol)!:value(r,q.sort);
 const sorted=[...matched].sort((a,b)=>{const x=rank(a),y=rank(b);if(x==null)return y==null?0:1;if(y==null)return -1;
  const d=typeof x==="string"?x.localeCompare(String(y)):x-(y as number);return sign*d||(position.get(a.symbol)!-position.get(b.symbol)!);});
 const pages=Math.max(1,Math.ceil(sorted.length/RANKED_PAGE_SIZE)),page=Math.min(q.page,pages);
 return {rows:sorted.slice((page-1)*RANKED_PAGE_SIZE,page*RANKED_PAGE_SIZE).map(r=>({...r,position:position.get(r.symbol)!})),matches:matched.length,page,pages,
  industries:[...new Set(rows.map(r=>r.industry))].sort(),flagged:rows.filter(r=>(q.all||r.listed!==false)&&sinceFlags(r.since).length>0).length,
  smaller:rows.filter(r=>r.listed===false).length};
}

/** Display aliases only; filtering and ranking retain the exact source industry. */
export function rankedIndustryLabel(industry:string){return industry==="Petroleum and Natural Gas"?"Petroleum and Gas":industry;}

/** Who is new in the top 20 and who dropped out since the month before. Null when that month is not known. */
export function topChanges(rows:readonly QualityListRow[],previous:readonly string[]|null|undefined,size=20,selection?:readonly string[]){
 if(previous==null)return null;
 const bySymbol=new Map(rows.map(r=>[r.symbol,r]));
 const top=selection?selection.flatMap(s=>{const row=bySymbol.get(s);return row?[row]:[];}):rows.filter(r=>r.listed!==false).slice(0,size);
 const before=new Set(previous.slice(0,size)),now=new Set(top.map(r=>r.symbol)),place=new Map(rows.map((r,i)=>[r.symbol,i+1]));
 return {entered:top.filter(r=>!before.has(r.symbol)).map(r=>({symbol:r.symbol,name:r.name,industry:r.industry,position:place.get(r.symbol)!})),
  left:[...before].filter(s=>!now.has(s)).map(symbol=>{const r=bySymbol.get(symbol);return {symbol,name:r?.name??symbol,industry:r?.industry??"",position:place.get(symbol)??null};})};
}

import type {LunaReport} from './luna';

export type LunaStockNote={key:string;headline:string;source:string|null;publishedAt:string;generatedAt:string;kind:'news'|'verification';impact:string;risk:string;question:string};

const symbolPattern=/^[A-Z][A-Z0-9.-]{0,14}$/;
const text=(value:unknown,max:number)=>typeof value==='string'?value.replace(/\s+/g,' ').trim().slice(0,max):'';
const stamp=(value:unknown)=>typeof value==='string'&&Number.isFinite(Date.parse(value));

/** Grouped shortlist reviews store one "SYMBOL: text" line per ticker; single-event reviews store plain text. */
function lineFor(value:unknown,symbol:string,grouped:boolean){
 if(typeof value!=='string')return '';
 if(!grouped)return text(value,600);
 const line=value.split('\n').find(row=>row.startsWith(symbol+': '));
 return line?text(line.slice(symbol.length+2),600):'';
}

/**
 * Luna's saved reviews that name this ticker, newest first. Reviews stay labelled
 * as AI drafts: nothing here changes scores, prices or other site evidence.
 */
export function lunaNotesFor(reports:unknown,symbol:string,limit=3):LunaStockNote[]{
 if(!Array.isArray(reports)||!symbolPattern.test(symbol))return [];
 const out:LunaStockNote[]=[];
 for(const raw of reports as Partial<LunaReport>[]){
  if(!raw||typeof raw!=='object'||raw.source==='why-moving'||!Array.isArray(raw.symbols)||!raw.symbols.includes(symbol)||typeof raw.key!=='string'||!stamp(raw.publishedAt)||!stamp(raw.generatedAt))continue;
  const grouped=raw.symbols.length>1&&(raw.kind==='verification'||Array.isArray(raw.memberKeys));
  const impact=lineFor(raw.impact,symbol,grouped),risk=lineFor(raw.risk,symbol,grouped),question=lineFor(raw.question,symbol,grouped);
  if(!impact&&!risk&&!question)continue;
  out.push({key:raw.key,headline:text(raw.headline,260),source:text(raw.source,80)||null,publishedAt:raw.publishedAt as string,generatedAt:raw.generatedAt as string,kind:raw.kind==='verification'?'verification':'news',impact,risk,question});
 }
 return out.sort((a,b)=>Date.parse(b.generatedAt)-Date.parse(a.generatedAt)).slice(0,Math.max(1,Math.min(limit,10)));
}

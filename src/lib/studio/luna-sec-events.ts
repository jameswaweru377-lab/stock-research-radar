import {createHash} from 'node:crypto';
import {evaluateOfficialReview} from '../sec/events';
import type {LunaEvent} from './luna';
import type {CompanyResearch,StudioSnapshot} from './types';

const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const fmt=(v:unknown,suffix='')=>finite(v)?String(Math.round(v*100)/100)+suffix:'unavailable';
const day=/^\d{4}-\d{2}-\d{2}$/;
const secUrl=/^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/\d+\/\d{18}\/\d{10}-\d{2}-\d{6}-index\.htm$/;
const clean=(s:string,max:number)=>s.replace(/\s+/g,' ').trim().slice(0,max);
type Filing={title:string;filed:string;url:string};

function filingsFor(c:CompanyResearch,now:Date):Filing[]{
 const out:Filing[]=[];
 const official=evaluateOfficialReview(c.fundamentals.officialReview,now);
 if(official.status==='review')out.push({title:official.topics.join('; '),filed:official.filing.filed,url:official.filing.url});
 for(const f of c.fundamentals.businessFilings??[])if(f&&typeof f.title==='string'&&typeof f.url==='string'&&typeof f.filed==='string')out.push(f);
 return out;
}

/**
 * Recent official SEC current reports (8-K item lists) for snapshot companies, as
 * Luna events. They carry the filing's reported items and the company's SEC
 * financial context, never the filing text, so Luna is told exactly that.
 */
export function secFilingEvents(snapshot:StudioSnapshot,now:Date,maxAgeDays=3,limit=8):LunaEvent[]{
 const today=Date.parse(now.toISOString().slice(0,10)+'T00:00:00Z');
 if(!Number.isFinite(today))return [];
 const seen=new Set<string>(),out:(LunaEvent&{filedMs:number})[]=[];
 for(const c of snapshot.companies){
  if(!/^[A-Z][A-Z0-9.-]{0,9}$/.test(c.symbol)||c.fundamentals.symbol!==c.symbol)continue;
  for(const f of filingsFor(c,now)){
   const filedMs=day.test(f.filed)?Date.parse(f.filed+'T00:00:00Z'):NaN;
   if(!Number.isFinite(filedMs)||filedMs>today||today-filedMs>maxAgeDays*86400000||!secUrl.test(f.url))continue;
   const items=clean(f.title,200);if(!items)continue;
   const key=createHash('sha256').update(JSON.stringify(['sec-8k-v1',c.symbol,f.url])).digest('hex');
   if(seen.has(key))continue;seen.add(key);
   const fd=c.fundamentals;
   const summary=clean(`Official SEC current report filed ${f.filed} by ${c.name} (${c.industry}). Reported 8-K items: ${items}. Only the item list is supplied, not the filing text. `+
    `SEC financial context as of ${fd.asOf??'unknown'}: revenue growth ${fmt(fd.revenueGrowth,'%')}, earnings growth ${fmt(fd.profitGrowth,'%')}, debt to assets ${fmt(fd.debtToAssets)}, annual P/E ${fmt(fd.pe)}.`,700);
   out.push({key,headline:clean(c.symbol+' SEC 8-K: '+items,260),summary,publishedAt:f.filed+'T00:00:00.000Z',source:'SEC EDGAR current report',symbols:[c.symbol],filedMs});
  }
 }
 return out.sort((a,b)=>b.filedMs-a.filedMs||a.symbols[0].localeCompare(b.symbols[0])).slice(0,limit).map(({key,headline,summary,publishedAt,source,symbols})=>({key,headline,summary,publishedAt,source,symbols}));
}

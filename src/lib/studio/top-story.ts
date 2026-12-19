import type {NewsItem} from "./types";
import type {FinnhubEvidence} from "./finnhub-evidence";
import {classifyNews} from "./news";
/** The one headline worth reading first. Facts only: a reported event, never a forecast. */
export type TopStory={symbol:string;headline:string;source:string;publishedAt:string;url:string|null;category:"earnings"|"regulatory"|"corporate"|"leadership";label:string};
const weight={earnings:4,corporate:3,regulatory:3,leadership:2} as const;
const labels={earnings:"Earnings",corporate:"Company news",regulatory:"Regulatory",leadership:"Leadership"} as const;
const DAY=24*3600_000;
export function pickTopStory(items:readonly NewsItem[],priority:readonly string[],now=new Date()):TopStory|null{
 const rank=(symbol:string)=>{const i=priority.indexOf(symbol);return i<0?0:priority.length-i;};
 const found=items.flatMap(item=>{
  const category=item.category;
  if(!item.material||!(category in weight))return [];
  const at=Date.parse(item.publishedAt);
  if(!Number.isFinite(at)||at>now.valueOf()||now.valueOf()-at>DAY)return [];
  const symbols=item.symbols.filter(s=>!item.unconfirmedSymbols?.includes(s));
  if(symbols.length!==1)return [];   // roundups that name many companies are not one company's news
  return [{item,symbol:symbols[0],category:category as keyof typeof weight,at}];
 });
 found.sort((a,b)=>weight[b.category]-weight[a.category]||rank(b.symbol)-rank(a.symbol)||b.at-a.at);
 const top=found[0];
 return top?{symbol:top.symbol,headline:top.item.headline,source:top.item.source,publishedAt:top.item.publishedAt,url:top.item.url,category:top.category,label:labels[top.category]}:null;
}

/** A general headline, not a ticker-specific or material-event classification. */
export type MarketTopStory={headline:string;publisher:string;publishedAt:string;url:string;provider?:"Alpaca"|"Finnhub";older?:boolean};
export function pickFinnhubMarketStory(evidence:FinnhubEvidence|undefined,now=new Date()):MarketTopStory|null{
 if(evidence?.category!=="market-news"||(evidence.status!=="ok"&&evidence.status!=="partial"))return null;
 let latest:MarketTopStory|null=null;
 for(const row of evidence.rows){
  const publisher=row.fields.find(field=>field.label==="Publisher")?.value;
  const at=row.date?Date.parse(row.date):NaN;
  // URLs are already validated by the server adapter. Require all display fields.
  if(!row.label.trim()||typeof publisher!=="string"||!publisher.trim()||!row.url||!row.date||!Number.isFinite(at)||at>now.valueOf()||now.valueOf()-at>DAY)continue;
  if(!latest||at>Date.parse(latest.publishedAt))latest={headline:row.label,publisher,publishedAt:row.date,url:row.url};
 }
 return latest;
}

type Candidate={story:TopStory|null;marketStory:MarketTopStory|null;headline:string;url:string|null;at:number;importance:number;relevance:number};
const WEEK=7*DAY;
const headlineKey=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
function linkKey(value:string|null){
 if(!value)return "";
 try{const url=new URL(value);url.hash="";for(const key of [...url.searchParams.keys()])if(/^utm_/i.test(key))url.searchParams.delete(key);url.searchParams.sort();return url.href;}catch{return "";}
}
function importance(headline:string){
 const c=classifyNews(headline);
 // Market-wide rate decisions and economic releases can outrank a company event.
 const macro=/\b(?:fed(?:eral reserve)?|fomc|central bank|inflation|cpi|jobs report|nonfarm payrolls|gdp|interest rates?)\b/i.test(headline)
  &&/\b(?:cuts?|raises?|holds?|hikes?|reports?|releases?|falls?|rises?|slows?|accelerates?|beats?|misses?|decision)\b/i.test(headline)
  &&!/\b(?:preview|ahead of|expected|could|might|forecast|predict|what to watch)\b/i.test(headline);
 return macro?5:c.material&&Object.hasOwn(weight,c.category)?weight[c.category as keyof typeof weight]:c.category==="market"?1:0;
}
function validLink(url:string|null|undefined):url is string{
 if(!url)return false;
 try{const parsed=new URL(url);return parsed.protocol==="https:"&&!parsed.username&&!parsed.password;}catch{return false;}
}
/** Rank both available feeds; no price, score or alert uses this editorial choice. */
export function pickCombinedTopStory(items:readonly NewsItem[],finnhub:FinnhubEvidence|undefined,priority:readonly string[],now=new Date()):{story:TopStory|null;marketStory:MarketTopStory|null}{
 const candidates:Candidate[]=[];
 const stamp=now.valueOf();
 const rank=(symbol:string)=>{const i=priority.indexOf(symbol);return i<0?0:priority.length-i;};
 const age=(at:number)=>stamp-at;
 const valid=(at:number,limit:number)=>Number.isFinite(at)&&age(at)>=0&&age(at)<=limit;
 for(const item of items){
  const at=Date.parse(item.publishedAt),symbols=item.symbols.filter(s=>!item.unconfirmedSymbols?.includes(s));
  if(!valid(at,3*DAY)||!item.headline.trim()||!item.source.trim()||!symbols.length)continue;
  const story=valid(at,DAY)?pickTopStory([item],priority,now):null;
  const url=validLink(item.url)?item.url:null;
  if(!story&&!url)continue;
  candidates.push({story:story?{...story,url}:null,marketStory:!story&&url?{headline:item.headline,publisher:item.source,publishedAt:item.publishedAt,url,provider:"Alpaca",older:age(at)>DAY}:null,headline:item.headline,url,at,importance:importance(item.headline),relevance:Math.max(...symbols.map(rank))});
 }
 if(finnhub?.category==="market-news"&&(finnhub.status==="ok"||finnhub.status==="partial"))for(const row of finnhub.rows){
  const at=row.date?Date.parse(row.date):NaN,publisher=row.fields.find(field=>field.label==="Publisher")?.value;
  if(!valid(at,WEEK)||!row.label.trim()||!row.date||typeof publisher!=="string"||!publisher.trim()||!validLink(row.url))continue;
  candidates.push({story:null,marketStory:{headline:row.label,publisher,publishedAt:row.date,url:row.url,provider:"Finnhub",older:age(at)>DAY},headline:row.label,url:row.url,at,importance:importance(row.label),relevance:0});
 }
 // Today's headlines always outrank older ones. When using older news, prefer the newest.
 candidates.sort((a,b)=>Number(age(b.at)<=DAY)-Number(age(a.at)<=DAY)||(age(a.at)<=DAY&&age(b.at)<=DAY?b.importance-a.importance:0)||b.at-a.at||b.relevance-a.relevance||Number(!!b.story)-Number(!!a.story));
 const urls=new Set<string>(),titles=new Set<string>();
 const unique=candidates.filter(c=>{const url=linkKey(c.url),title=headlineKey(c.headline);if((url&&urls.has(url))||(title&&titles.has(title)))return false;if(url)urls.add(url);if(title)titles.add(title);return true;});
 const top=unique[0];
 return {story:top?.story??null,marketStory:top?.marketStory??null};
}

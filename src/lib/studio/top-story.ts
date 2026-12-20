import type {NewsItem} from "./types";
import type {FinnhubEvidence} from "./finnhub-evidence";
import {isCompanyCatalyst,companyEvent} from "./company-news";
/** The one headline worth reading first. Facts only: a reported event, never a forecast. */
export type TopStory={symbol:string;headline:string;source:string;publishedAt:string;url:string|null;category:"earnings"|"regulatory"|"corporate"|"leadership";label:string};
const weight={earnings:4,corporate:3,regulatory:3,leadership:4} as const;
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
  if(!isMarketCatalyst(row.label)||!row.label.trim()||typeof publisher!=="string"||!publisher.trim()||!row.url||!row.date||!Number.isFinite(at)||at>now.valueOf()||now.valueOf()-at>DAY)continue;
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
/** Require a concrete US economic or sector event, not general world news or speculation. */
export function isMarketCatalyst(headline:string):boolean{
 if(/\b(?:preview|ahead of|expected to|could|might|forecast|predict|what to watch|stocks? to (?:buy|watch)|roundup|opinion)\b/i.test(headline))return false;
 const us=/\b(?:U\.?S\.?|United States|Federal Reserve|FOMC|Fed|American)\b/i.test(headline);
 const macro=/\b(?:Fed(?:eral Reserve)?|FOMC|inflation|CPI|PCE|jobs report|nonfarm payrolls|GDP|interest rates?|unemployment|Treasury yields?)\b/i.test(headline);
 const action=/\b(?:cuts?|raises?|holds?|hikes?|reports?|releases?|falls?|rises?|slows?|accelerates?|beats?|misses?|decision|surges?|drops?|adds?|changes?)\b/i.test(headline);
 const sector=/\b(?:semiconductors?|chipmakers?|AI chips?|oil supply|energy supply|shipping lanes?|export controls?|export restrictions?|tariffs?)\b/i.test(headline);
 const sectorAction=/\b(?:imposes?|announces?|implements?|tightens?|lifts?|bans?|halts?|disrupts?|restricts?|cuts?|blocks?|closes?|expands?|raises?|suspends?)\b/i.test(headline);
 return us&&((macro&&action)||(sector&&sectorAction));
}
function importance(headline:string,company:boolean){
 return isMarketCatalyst(headline)?5:company?(companyEvent(headline).priority==="high"?4:2):0;
}
function validLink(url:string|null|undefined):url is string{
 if(!url)return false;
 try{const parsed=new URL(url);return parsed.protocol==="https:"&&!parsed.username&&!parsed.password;}catch{return false;}
}
/** Rank both available feeds; no price, score or alert uses this editorial choice. */
export function pickCombinedTopStory(items:readonly NewsItem[],finnhub:FinnhubEvidence|undefined,priority:readonly string[],now=new Date(),onScreened?:(screened:number,eligible:number)=>void):{story:TopStory|null;marketStory:MarketTopStory|null}{
 const candidates:Candidate[]=[];
 const stamp=now.valueOf();
 const rank=(symbol:string)=>{const i=priority.indexOf(symbol);return i<0?0:priority.length-i;};
 const age=(at:number)=>stamp-at;
 const valid=(at:number,limit:number)=>Number.isFinite(at)&&age(at)>=0&&age(at)<=limit;
 for(const item of items){
  const at=Date.parse(item.publishedAt),symbols=item.symbols.filter(s=>!item.unconfirmedSymbols?.includes(s));
  if(!valid(at,3*DAY)||!item.headline.trim()||!item.source.trim()||!symbols.length)continue;
  const eligible=symbols.filter(symbol=>rank(symbol)>0&&isCompanyCatalyst(item.headline,symbol));
  const macro=isMarketCatalyst(item.headline);
  if(!eligible.length&&!macro)continue;
  const story=valid(at,DAY)&&eligible.length===1?pickTopStory([{...item,symbols:eligible}],priority,now):null;
  const url=validLink(item.url)?item.url:null;
  if(!story&&!url)continue;
  candidates.push({story:story?{...story,url}:null,marketStory:!story&&url?{headline:item.headline,publisher:item.source,publishedAt:item.publishedAt,url,provider:"Alpaca",older:age(at)>DAY}:null,headline:item.headline,url,at,importance:importance(item.headline,eligible.length>0),relevance:Math.max(0,...eligible.map(rank))});
 }
 if(finnhub?.category==="market-news"&&(finnhub.status==="ok"||finnhub.status==="partial"))for(const row of finnhub.rows){
  const at=row.date?Date.parse(row.date):NaN,publisher=row.fields.find(field=>field.label==="Publisher")?.value;
  if(!valid(at,WEEK)||!row.label.trim()||!row.date||typeof publisher!=="string"||!publisher.trim()||!validLink(row.url))continue;
  const eligible=priority.filter(symbol=>/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol)&&isCompanyCatalyst(row.label,symbol));
  if(!eligible.length&&!isMarketCatalyst(row.label))continue;
  candidates.push({story:null,marketStory:{headline:row.label,publisher,publishedAt:row.date,url:row.url,provider:"Finnhub",older:age(at)>DAY},headline:row.label,url:row.url,at,importance:importance(row.label,eligible.length>0),relevance:Math.max(0,...eligible.map(rank))});
 }
 // Today's headlines always outrank older ones. When using older news, prefer the newest.
 candidates.sort((a,b)=>Number(age(b.at)<=DAY)-Number(age(a.at)<=DAY)||(age(a.at)<=DAY&&age(b.at)<=DAY?b.importance-a.importance:0)||b.at-a.at||b.relevance-a.relevance||Number(!!b.story)-Number(!!a.story));
 const urls=new Set<string>(),titles=new Set<string>();
 const unique=candidates.filter(c=>{const url=linkKey(c.url),title=headlineKey(c.headline);if((url&&urls.has(url))||(title&&titles.has(title)))return false;if(url)urls.add(url);if(title)titles.add(title);return true;});
 onScreened?.(items.length+(finnhub?.category==='market-news'&&(finnhub.status==='ok'||finnhub.status==='partial')?finnhub.rows.length:0),candidates.length);
 const top=unique[0];
 return {story:top?.story??null,marketStory:top?.marketStory??null};
}

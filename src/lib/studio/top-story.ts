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
/** Editorial relevance from reported headline facts, without predicting a price move.
 * Keep this separate from the review classifier used for scores and alerts. */
function importance(headline:string){
 // Exclude advice, routine notices and speculation before classifying events.
 if(/\b(?:preview|ahead of|what to (?:watch|expect)|stocks? to (?:buy|sell|watch|avoid)|best stocks?|top stocks?|stock picks?|should you|how to|price prediction|investment tips|webinar|schedules?|scheduled|earnings call|conference call|earnings release date|reporting date|could|might|rumou?rs?|speculat\w*|expected to (?:report|release|announce|cut|raise|acquire))\b/i.test(headline))return 0;
 const rateDecision=/\b(?:fed(?:eral reserve)?|fomc|central bank)\b/i.test(headline)
  &&/\b(?:cuts?|raises?|holds?|hikes?|lowers?|keeps?|leaves?|slashes?|pauses?|maintains?)\b/i.test(headline)
  &&/\b(?:rates?|monetary policy|basis points)\b/i.test(headline);
 const economicRelease=/\b(?:inflation|cpi|ppi|jobs report|nonfarm payrolls|jobless claims|unemployment|gdp|consumer spending|retail sales)\b/i.test(headline)
  &&/\b(?:reports?|releases?|falls?|fell|rises?|rose|slows?|accelerates?|beats?|misses?|jumps?|surges?|drops?|increases?|decreases?|grows?|shrinks?|holds?|unchanged|adds?|unexpectedly)\b/i.test(headline);
 if(rateDecision||economicRelease)return 5;
 const c=classifyNews(headline);
 // Material corporate developments, including earnings and regulatory actions.
 if(c.material&&Object.hasOwn(weight,c.category))return weight[c.category as keyof typeof weight];
 const policy=/\b(?:tariffs?|export controls?|export restrictions?|trade sanctions?)\b/i.test(headline)
  &&/\b(?:imposes?|imposed|raises?|raised|cuts?|cut|lifts?|lifted|announces?|announced|blocks?|blocked|bans?|banned|tightens?|tightened|takes? effect)\b/i.test(headline);
 if(policy)return 4;
 const action=/\b(?:wins?|won|secures?|secured|awarded|signs?|signed|lands?|agrees? to|announces?|announced|cancels?|cancelled|terminates?|terminated)\b/i.test(headline);
 const deal=action&&/\b(?:contracts?|orders?|supply agreement|licensing agreement|joint venture|partnership)\b/i.test(headline);
 const analyst=/\b(?:price target|target price|rating|coverage)\b/i.test(headline)&&/\b(?:upgrad\w*|downgrad\w*|raises?|raised|lowers?|lowered|cuts?|hikes?|initiates?)\b/i.test(headline);
 const operations=/\b(?:layoffs?|job cuts?|plant closure|factory closure|production halt|supply disruption|production cuts?|dividend (?:cut|increase|suspension)|share buyback|stock repurchase|debt default|credit downgrade)\b/i.test(headline);
 if(deal||analyst||operations)return 3;
 // Geopolitical news qualifies only when the headline states a market move or
 // a concrete economic disruption, rather than just describing a threat.
 const marketMove=/\b(?:s&p 500|nasdaq|dow(?: jones)?|wall street|us stocks?|u\.s\. stocks?|stock markets?|stock futures|treasury yields?|oil prices?|crude oil|brent crude|wti crude|energy prices?|bond yields?)\b/i.test(headline)
  &&/\b(?:rises?|rose|falls?|fell|jumps?|surges?|slides?|slumps?|drops?|tumbles?|rall(?:y|ies|ied)|sinks?|climbs?|gains?|loses?|plunges?|hits?|soars?|spikes?|closes? (?:higher|lower))\b/i.test(headline);
 const disruption=/\b(?:oil|crude|natural gas|energy|global shipping|shipping routes?)\b/i.test(headline)
  &&/\b(?:supply|exports?|shipments?|production|shipping routes?)\b/i.test(headline)
  &&/\b(?:halts?|halted|suspends?|suspended|disrupts?|disrupted|blocks?|blocked|shuts? down|shut down)\b/i.test(headline);
 return marketMove||disruption?2:0;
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
  const significance=importance(item.headline);
  if(!significance)continue;
  const story=valid(at,DAY)?pickTopStory([item],priority,now):null;
  const url=validLink(item.url)?item.url:null;
  if(!url)continue;
  candidates.push({story:story?{...story,url}:null,marketStory:!story?{headline:item.headline,publisher:item.source,publishedAt:item.publishedAt,url,provider:"Alpaca",older:age(at)>DAY}:null,headline:item.headline,url,at,importance:significance,relevance:Math.max(...symbols.map(rank))});
 }
 if(finnhub?.category==="market-news"&&(finnhub.status==="ok"||finnhub.status==="partial"))for(const row of finnhub.rows){
  const at=row.date?Date.parse(row.date):NaN,publisher=row.fields.find(field=>field.label==="Publisher")?.value;
  if(!valid(at,WEEK)||!row.label.trim()||!row.date||typeof publisher!=="string"||!publisher.trim()||!validLink(row.url))continue;
  const significance=importance(row.label);
  if(!significance)continue;
  candidates.push({story:null,marketStory:{headline:row.label,publisher,publishedAt:row.date,url:row.url,provider:"Finnhub",older:age(at)>DAY},headline:row.label,url:row.url,at,importance:significance,relevance:0});
 }
 // Rank only qualifying events. Current news comes first; older fallback stays dated.
 candidates.sort((a,b)=>Number(age(b.at)<=DAY)-Number(age(a.at)<=DAY)||(age(a.at)<=DAY&&age(b.at)<=DAY?b.importance-a.importance:0)||b.at-a.at||b.relevance-a.relevance||Number(!!b.story)-Number(!!a.story));
 const urls=new Set<string>(),titles=new Set<string>();
 const unique=candidates.filter(c=>{const url=linkKey(c.url),title=headlineKey(c.headline);if((url&&urls.has(url))||(title&&titles.has(title)))return false;if(url)urls.add(url);if(title)titles.add(title);return true;});
 const top=unique[0];
 return {story:top?.story??null,marketStory:top?.marketStory??null};
}

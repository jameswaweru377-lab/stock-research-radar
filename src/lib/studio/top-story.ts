import type {NewsItem} from "./types";
import type {FinnhubEvidence} from "./finnhub-evidence";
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
export type MarketTopStory={headline:string;publisher:string;publishedAt:string;url:string};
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

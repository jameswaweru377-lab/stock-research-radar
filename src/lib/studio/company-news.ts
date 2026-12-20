import type {FinnhubEvidence,FinnhubEvidenceStatus} from "./finnhub-evidence";
import type {NewsEvidence} from "./types";
import {classifyNews,issuerCorroborated} from "./news";

export type CompanyHeadline={
 headline:string;publisher:string;publishedAt:string;url:string|null;
 providers:("Alpaca"|"Finnhub")[];review:boolean;unconfirmed:boolean;
 priority?:"high"|"moderate";eventLabel?:string;relatedLinks?:{publisher:string;url:string}[];
};
export type CompanyNewsFeed={status:FinnhubEvidenceStatus|"not-needed";retrievedAt:string|null};
export type CompanyNewsResult={symbol:string;items:CompanyHeadline[];alpaca:CompanyNewsFeed;finnhub:CompanyNewsFeed};
function safeLink(value:string|null|undefined){
 if(!value)return null;
 try{const url=new URL(value);return url.protocol==="https:"&&!url.username&&!url.password?url.href:null;}catch{return null;}
}
function linkKey(value:string|null){
 if(!value)return "";
 const url=new URL(value);url.hash="";
 for(const key of [...url.searchParams.keys()])if(/^utm_/i.test(key))url.searchParams.delete(key);
 url.searchParams.sort();return url.href;
}
const headlineKey=(value:string)=>value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
/** Reject promotional or routine editorial formats before any news ranking or AI review. */
export function isNewsNoise(headline:string):boolean{return /\b(?:stocks? to (?:buy|sell|watch|avoid)|best stocks?|top stocks?|should you (?:buy|sell)|is .{0,70} (?:a buy|a good investment)|stock picks?|market roundup|market wrap|earnings preview|what to (?:watch|expect)|price prediction|how to invest|investment tips|hands[- ]on review|product review|charity event|community sponsorship|webinar)\b/i.test(headline);}
/** Headline-only triage; it cannot establish actual price impact. */
export function isCompanyCatalyst(headline:string,symbol:string,name?:string):boolean{
 // Reject stock-picking articles, roundups, generic advice and speculative previews.
 if(isNewsNoise(headline))return false;
 // A material event in a separate clause about another company does not qualify.
 return headline.split(/;|\b(?:while|whereas|as)\b/i).some(clause=>{
  if(!issuerCorroborated(symbol,clause,name))return false;
  if(/\b(?:including|alongside|compared (?:with|to)|such as|among)\b/i.test(clause)){
   const primary=clause.split(/\b(?:including|alongside|compared (?:with|to)|such as|among)\b/i)[0];
   if(!issuerCorroborated(symbol,primary,name))return false;
  }
  if(classifyNews(clause).material)return true;
  // Additional concrete catalyst types not covered by the common review classifier.
  const analyst=/\b(?:price target|target price|rating|coverage)\b/i.test(clause)&&/\b(?:upgrad\w*|downgrad\w*|raises?|raised|lowers?|lowered|cuts?|hikes?|initiates?|reinstates?)\b/i.test(clause);
  const deal=/\b(?:wins?|won|secures?|secured|awarded|signs?|signed|lands?|landed|announces?|announced|cancels?|cancelled|terminates?|terminated)\b/i.test(clause)&&/\b(?:contracts?|orders?|partnership|supply agreement|licensing agreement|joint venture|deal)\b/i.test(clause);
  const product=/\b(?:launches?|unveils?|introduces?|begins shipping|starts production|delays?|halts?|recalls?)\b/i.test(clause)&&/\b(?:next[- ]generation|flagship|AI chips?|new chips?|new processors?|commercial production|new drug|new treatment)\b/i.test(clause);
  const operations=/\b(?:layoffs?|job cuts?|plant closure|factory closure|production halt|supply disruption|production cuts?|capacity expansion|dividend (?:cut|increase|suspension)|share buyback|stock repurchase|debt default|credit downgrade)\b/i.test(clause);
  return analyst||deal||product||operations;
 });
}
/** Potential significance based on the headline, without claiming observed price impact. */
export function companyEvent(headline:string):{priority:"high"|"moderate";label:string;kind:string}{
 const h=headline.toLowerCase();
 const rules:[RegExp,"high"|"moderate",string,string][]=[
  [/\b(?:ceo|chief executive)\b.*\b(?:resign\w*|retir\w*|steps? down|stepping down|oust\w*|fired|dismiss\w*|depart\w*|appoint\w*|replac\w*)\b|\b(?:fires?|ousts?|appoints?|replaces?|names?|dismisses?)\b.*\b(?:ceo|chief executive)\b/,"high","Leadership change","leadership"],
  [/\b(?:earnings|quarterly|revenue|profits?|guidance|results|full.year outlook)\b/,"high","Financial results or outlook","financial"],
  [/\b(?:export controls?|export restrictions?|regulat\w*|fda|sec|doj|ftc|antitrust|lawsuit|recall\w*|investigat\w*|sanction\w*)\b/,"high","Regulatory development","regulatory"],
  [/\b(?:bankruptcy|chapter 11|acqui\w*|merger|takeover|data breach|cyber.?attack|restructur\w*)\b/,"high","Corporate development","corporate"],
  [/\b(?:contract|supply agreement|supply deal|production halt|layoffs?|job cuts?|debt default|credit downgrade)\b/,"high","Commercial or operational event","operations"],
  [/\b(?:price target|target price|rating|coverage)\b/,"moderate","Analyst action","analyst"],
  [/\b(?:launch\w*|unveil\w*|introduc\w*|shipping|production)\b/,"moderate","Product development","product"],
  [/\b(?:partnership|deal|agreement|orders?)\b/,"moderate","Commercial development","deal"],
  [/\b(?:ceo|cfo|chief executive|chief financial|director|president)\b/,"moderate","Leadership change","leadership"]
 ];
 const rule=rules.find(([pattern])=>pattern.test(h));
 return rule?{priority:rule[1],label:rule[2],kind:rule[3]}:{priority:"moderate",label:"Company development",kind:"other"};
}
/** Merge only closely timed reports with the same event kind and distinctive numeric evidence.
 * Without corroborating details, keep separate stories to avoid combining different events. */
function eventKey(item:CompanyHeadline):string|null{
 const {kind}=companyEvent(item.headline);
 if(kind==="other")return null;
 const facts=(item.headline.toLowerCase().match(/\$[\d,.]+\s*(?:billion|million|bn|m)\b|\bq[1-4]\b|\b20\d{2}\b/g)??[]).map(x=>x.replace(/\s/g,"")).sort();
 if(!facts.length)return null;
 const direction=/\b(?:cut\w*|lower\w*|miss\w*|fall\w*|reject\w*)\b/i.test(item.headline)?"down":/\b(?:rais\w*|beat\w*|win\w*|won|secur\w*|sign\w*|approv\w*|increas\w*)\b/i.test(item.headline)?"up":"neutral";
 return [kind,direction,new Date(item.publishedAt).toISOString().slice(0,10),...facts].join("|");
}
export function combineCompanyNews(symbol:string,alpaca:NewsEvidence|null,finnhub:FinnhubEvidence|null,now=new Date(),name?:string,onScreened?:(screened:number,eligible:number)=>void):CompanyNewsResult{
 const alpacaOk=alpaca?.status==="ok",finnhubCompany=finnhub?.category==="company-news";
 const finnStatus=finnhubCompany?finnhub.status:"unavailable";
 const candidates:CompanyHeadline[]=[];
 if(alpacaOk)for(const item of alpaca.items.slice(0,50)){
  if(!item.symbols.includes(symbol))continue;
  candidates.push({headline:item.headline,publisher:item.source,publishedAt:item.publishedAt,url:safeLink(item.url),providers:["Alpaca"],review:item.material,unconfirmed:!!item.unconfirmedSymbols?.includes(symbol)});
 }
 if(finnhubCompany&&(finnStatus==="ok"||finnStatus==="partial"))for(const row of finnhub.rows.slice(0,12)){
  const publisher=row.fields.find(f=>f.label==="Publisher")?.value,url=safeLink(row.url);
  if(typeof publisher!=="string"||!publisher.trim()||!row.date||!url)continue;
  candidates.push({headline:row.label,publisher,publishedAt:row.date,url,providers:["Finnhub"],review:false,unconfirmed:false});
 }
 const valid=candidates.filter(item=>item.headline.trim()&&item.publisher.trim()&&Number.isFinite(Date.parse(item.publishedAt))&&Date.parse(item.publishedAt)<=now.valueOf()&&isCompanyCatalyst(item.headline,symbol,name));
 onScreened?.(candidates.length,valid.length);
 valid.sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
 let alpacaCount=0;
 const items:CompanyHeadline[]=[];
 const byEvent=new Map<string,CompanyHeadline>();
 const byTitle=new Map<string,CompanyHeadline>(),byLink=new Map<string,CompanyHeadline>();
 for(const item of valid){
  if(item.providers[0]==="Alpaca"&&++alpacaCount>12)continue;
  const event=companyEvent(item.headline);
  item.priority=event.priority;item.eventLabel=event.label;
  const signature=eventKey(item);
  const title=headlineKey(item.headline),link=linkKey(item.url);
  const existing=(link?byLink.get(link):undefined)||(title?byTitle.get(title):undefined)||(signature?byEvent.get(signature):undefined);
  const kept=existing??item;
  if(existing){
   for(const provider of item.providers)if(!existing.providers.includes(provider))existing.providers.push(provider);
   existing.review||=item.review;existing.unconfirmed||=item.unconfirmed;
   if(item.url&&item.url!==existing.url){
    existing.relatedLinks??=[];
    if(!existing.relatedLinks.some(link=>link.url===item.url))existing.relatedLinks.push({publisher:item.publisher,url:item.url});
   }
   existing.url??=item.url;
  }else items.push(item);
  if(title)byTitle.set(title,kept);
  if(link)byLink.set(link,kept);
  if(signature)byEvent.set(signature,kept);
 }
 items.sort((a,b)=>Number(b.priority==="high")-Number(a.priority==="high")||Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
 return {symbol,items,alpaca:{status:alpacaOk?(alpaca.items.some(item=>item.symbols.includes(symbol))?"ok":"empty"):"unavailable",retrievedAt:alpaca?.retrievedAt??null},finnhub:{status:finnStatus,retrievedAt:finnhubCompany?finnhub.retrievedAt:null}};
}

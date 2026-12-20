import type {FinnhubEvidence,FinnhubEvidenceStatus} from "./finnhub-evidence";
import type {NewsEvidence} from "./types";
import {classifyNews,issuerCorroborated} from "./news";

export type CompanyHeadline={
 headline:string;publisher:string;publishedAt:string;url:string|null;
 providers:("Alpaca"|"Finnhub")[];review:boolean;unconfirmed:boolean;
};
export type CompanyNewsFeed={status:FinnhubEvidenceStatus;retrievedAt:string|null};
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
/** Headline-only triage, scoped to this news tab. It cannot establish actual price impact. */
export function isCompanyCatalyst(headline:string,symbol:string,name?:string):boolean{
 // Reject stock-picking articles, roundups, generic advice and speculative previews.
 if(/\b(?:stocks? to (?:buy|sell|watch|avoid)|best stocks?|top stocks?|should you (?:buy|sell)|is .{0,70} (?:a buy|a good investment)|stock picks?|market roundup|market wrap|earnings preview|what to (?:watch|expect)|price prediction|how to invest|investment tips|hands[- ]on review|product review|charity event|community sponsorship|webinar)\b/i.test(headline))return false;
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
export function combineCompanyNews(symbol:string,alpaca:NewsEvidence|null,finnhub:FinnhubEvidence|null,now=new Date(),name?:string):CompanyNewsResult{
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
 valid.sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
 let alpacaCount=0;
 const items:CompanyHeadline[]=[];
 const byTitle=new Map<string,CompanyHeadline>(),byLink=new Map<string,CompanyHeadline>();
 for(const item of valid){
  if(item.providers[0]==="Alpaca"&&++alpacaCount>12)continue;
  const title=headlineKey(item.headline),link=linkKey(item.url);
  const existing=(link?byLink.get(link):undefined)||(title?byTitle.get(title):undefined);
  const kept=existing??item;
  if(existing){
   for(const provider of item.providers)if(!existing.providers.includes(provider))existing.providers.push(provider);
   existing.review||=item.review;existing.unconfirmed||=item.unconfirmed;
   existing.url??=item.url;
  }else items.push(item);
  if(title)byTitle.set(title,kept);
  if(link)byLink.set(link,kept);
 }
 return {symbol,items,alpaca:{status:alpacaOk?(alpaca.items.some(item=>item.symbols.includes(symbol))?"ok":"empty"):"unavailable",retrievedAt:alpaca?.retrievedAt??null},finnhub:{status:finnStatus,retrievedAt:finnhubCompany?finnhub.retrievedAt:null}};
}

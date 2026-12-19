import type {FinnhubEvidence,FinnhubEvidenceStatus} from "./finnhub-evidence";
import type {NewsEvidence} from "./types";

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
export function combineCompanyNews(symbol:string,alpaca:NewsEvidence|null,finnhub:FinnhubEvidence|null,now=new Date()):CompanyNewsResult{
 const alpacaOk=alpaca?.status==="ok",finnhubCompany=finnhub?.category==="company-news";
 const finnStatus=finnhubCompany?finnhub.status:"unavailable";
 const candidates:CompanyHeadline[]=[];
 if(alpacaOk)for(const item of alpaca.items.slice(0,12)){
  if(!item.symbols.includes(symbol))continue;
  candidates.push({headline:item.headline,publisher:item.source,publishedAt:item.publishedAt,url:safeLink(item.url),providers:["Alpaca"],review:item.material,unconfirmed:!!item.unconfirmedSymbols?.includes(symbol)});
 }
 if(finnhubCompany&&(finnStatus==="ok"||finnStatus==="partial"))for(const row of finnhub.rows.slice(0,12)){
  const publisher=row.fields.find(f=>f.label==="Publisher")?.value,url=safeLink(row.url);
  if(typeof publisher!=="string"||!publisher.trim()||!row.date||!url)continue;
  candidates.push({headline:row.label,publisher,publishedAt:row.date,url,providers:["Finnhub"],review:false,unconfirmed:false});
 }
 const valid=candidates.filter(item=>item.headline.trim()&&item.publisher.trim()&&Number.isFinite(Date.parse(item.publishedAt))&&Date.parse(item.publishedAt)<=now.valueOf());
 valid.sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
 const items:CompanyHeadline[]=[];
 const byTitle=new Map<string,CompanyHeadline>(),byLink=new Map<string,CompanyHeadline>();
 for(const item of valid){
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

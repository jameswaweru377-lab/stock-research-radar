import type { NewsEvidence, NewsItem } from "./types";

/** Source-linked reporting, not a structured rating feed or analyst consensus. */
export function analystReports(symbol:string, news:NewsEvidence|null|undefined, now=new Date()):NewsItem[]{
 if(news?.status!=="ok"||!news.retrievedAt||!Number.isFinite(Date.parse(news.retrievedAt))||Date.parse(news.retrievedAt)>now.getTime()||now.getTime()-Date.parse(news.retrievedAt)>15*60_000)return [];
 const seen=new Set<string>();
 return [...news.items].sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)).filter(item=>{
  const timestamp=Date.parse(item.publishedAt);
  if(!Number.isFinite(timestamp)||timestamp>now.getTime()||now.getTime()-timestamp>72*3600_000||!item.symbols.includes(symbol)||item.unconfirmedSymbols?.includes(symbol)||item.symbols.length!==1||!item.url||seen.has(item.url))return false;
  try { if(new URL(item.url).protocol!=="https:")return false; } catch{return false;}
  if(!/\b(?:price target|analyst ratings?|upgrades?|downgrades?|initiates? coverage|reiterates? (?:a )?(?:buy|hold|sell|outperform|neutral)|maintains? (?:a )?(?:buy|hold|sell|outperform|neutral))\b/i.test(item.headline))return false;
  seen.add(item.url);return true;
 }).slice(0,12);
}

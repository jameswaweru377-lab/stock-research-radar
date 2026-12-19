import type {FinnhubRow} from "../studio/finnhub-evidence";
import {companyKey,type SecIpo} from "../sec/ipo-filings";

export type IpoItem={id:string;symbol:string;name:string;date:string;exchange:string;status:string;shares:number|null;price:string|null;raise:number|null;spac:boolean;upcoming:boolean;secUrl?:string};
const field=(r:FinnhubRow,label:string)=>r.fields.find(f=>f.label===label)?.value??null;
/** Turns Finnhub IPO rows into list items: today and later first (soonest first), then the last two weeks (newest first). */
export function ipoItems(rows:FinnhubRow[],today:string):IpoItem[]{
 const items=rows.flatMap(r=>{
  const [symbol,...rest]=r.label.split(" · "),name=rest.join(" · ")||symbol;
  if(!r.date)return [];
  const shares=typeof field(r,"Shares offered")==="number"?field(r,"Shares offered") as number:null;
  const price=typeof field(r,"Indicative offer price/range")==="string"?field(r,"Indicative offer price/range") as string:null;
  const high=price?Math.max(...price.split("-").map(Number)):NaN;
  return [{id:r.id,symbol,name,date:r.date,exchange:String(field(r,"Exchange")??""),status:String(field(r,"Status")??""),shares,price,
   // shortcut: raise uses the top of the price range, not the final price, and ignores the over-allotment.
   raise:shares!=null&&Number.isFinite(high)?shares*high:null,spac:/acquisition|spac|blank check/i.test(name),upcoming:r.date>=today}];
 });
 return items.sort((a,b)=>a.upcoming!==b.upcoming?(a.upcoming?-1:1):a.upcoming?a.date.localeCompare(b.date):b.date.localeCompare(a.date));
}

/** Adds priced IPOs from SEC final prospectuses. A deal both feeds know is marked priced; one only the SEC knows is added
 * under its prospectus filing date, which is usually the day after pricing. */
export function withSecIpos(items:IpoItem[],sec:SecIpo[]):IpoItem[]{
 const byKey=new Map(items.map(i=>[companyKey(i.name),i]));
 const out=items.map(i=>({...i}));
 for(const s of sec){
  const match=byKey.get(companyKey(s.name));
  const known=match&&out.find(i=>i.id===match.id);
  if(known){if(known.status!=="withdrawn"){known.status="priced";known.secUrl=s.url;}continue;}
  out.push({id:"sec-"+s.cik,symbol:s.symbol??"No ticker yet",name:s.name,date:s.filed,exchange:s.exchange??"US",status:"priced",shares:null,price:null,raise:null,
   spac:/acquisition|spac|blank check/i.test(s.name),upcoming:false,secUrl:s.url});
 }
 return out.sort((a,b)=>a.upcoming!==b.upcoming?(a.upcoming?-1:1):a.upcoming?a.date.localeCompare(b.date):b.date.localeCompare(a.date));
}

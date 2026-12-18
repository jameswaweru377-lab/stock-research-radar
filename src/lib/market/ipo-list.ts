import type {FinnhubRow} from "../studio/finnhub-evidence";

export type IpoItem={id:string;symbol:string;name:string;date:string;exchange:string;status:string;shares:number|null;price:string|null;raise:number|null;spac:boolean;upcoming:boolean};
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

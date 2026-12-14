/**
 * What happened to a Ranked stock after its monthly ranking date: results releases filed with the SEC
 * (Form 8-K, Item 2.02) and its price since then. Descriptive notes, not sell signals: a pre-registered
 * test (docs/EARNINGS_DROP_EXIT_PREREGISTRATION.md) found selling right after a bad results day did worse
 * than waiting for the monthly update.
 */
export type SinceResult={date:string;accepted:string;form:string;url:string};
export type SinceRow={base:number|null;baseDay:string|null;last:number|null;lastDay:string|null;change:number|null;
 worst:{day:string;change:number}|null;results:SinceResult[];checkedAt:string|null};
export type SinceFile={version:1;asof:string;priceSession:string|null;updatedAt:string;feedAt:string|null;
 /** Feed filings already handled (accession numbers, newest last, capped). */ feedSeen?:string[];bySymbol:Record<string,SinceRow>};
export type DailyClose={t:string;c:number};

/** A one-day fall at least this big, or a fall since the ranking date at least this big, is flagged. */
export const BIG_FALL=-0.10;

export const emptySince=():SinceRow=>({base:null,baseDay:null,last:null,lastDay:null,change:null,worst:null,results:[],checkedAt:null});

/** Price since the ranking date from daily closes (oldest first). Base = the close on the ranking date, or the
 * last close before it; the worst day only counts days after the ranking date. */
export function priceSince(asof:string,bars:readonly DailyClose[]):Pick<SinceRow,"base"|"baseDay"|"last"|"lastDay"|"change"|"worst">{
 const rows=bars.filter(b=>Number.isFinite(b.c)&&b.c>0).map(b=>({day:b.t.slice(0,10),c:b.c}));
 let baseIndex=-1;for(let i=0;i<rows.length;i++)if(rows[i].day<=asof)baseIndex=i;
 if(baseIndex<0)return {base:null,baseDay:null,last:null,lastDay:null,change:null,worst:null};
 const base=rows[baseIndex],last=rows[rows.length-1];
 let worst:{day:string;change:number}|null=null;
 for(let i=baseIndex+1;i<rows.length;i++){const ch=rows[i].c/rows[i-1].c-1;if(!worst||ch<worst.change)worst={day:rows[i].day,change:ch};}
 return {base:base.c,baseDay:base.day,last:last.c,lastDay:last.day,change:last.day>base.day?last.c/base.c-1:null,worst};
}

type Recent={form?:unknown[];filingDate?:unknown[];acceptanceDateTime?:unknown[];items?:unknown[];accessionNumber?:unknown[];primaryDocument?:unknown[]};
/** Results releases (8-K or 8-K/A with Item 2.02) the market could react to after the ranking date's close:
 * filed after that day, or on it at or after 16:00 New York time. Newest first. */
export function resultsAfter(asof:string,submissions:unknown):SinceResult[]{
 const s=submissions as {cik?:unknown;filings?:{recent?:Recent}}|null;
 const r=s?.filings?.recent,cik=Number(s?.cik);
 if(!r||!Array.isArray(r.form))return [];
 const out:SinceResult[]=[];
 for(let i=0;i<r.form.length;i++){
  const form=String(r.form[i]),date=String(r.filingDate?.[i]??""),accepted=String(r.acceptanceDateTime?.[i]??""),items=String(r.items?.[i]??"");
  if(form!=="8-K"&&form!=="8-K/A")continue;
  if(!items.replace(/\s/g,"").split(",").includes("2.02"))continue;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<asof||(date===asof&&accepted.slice(11,16)<"16:00"))continue;
  const acc=String(r.accessionNumber?.[i]??""),doc=String(r.primaryDocument?.[i]??"");
  const url=Number.isFinite(cik)&&/^\d{10}-\d{2}-\d{6}$/.test(acc)?`https://www.sec.gov/Archives/edgar/data/${cik}/${acc.replace(/-/g,"")}/${doc&&/^[\w.-]+$/.test(doc)?doc:acc+"-index.htm"}`:"https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&type=8-K&CIK="+(Number.isFinite(cik)?cik:"");
  out.push({date,accepted,form,url});
 }
 return out.sort((a,b)=>b.date.localeCompare(a.date)||b.accepted.localeCompare(a.accepted));
}

export type FeedEntry={cik:number;accession:string;filed:string;updated:string;items:string[]|null};
const unescape=(s:string)=>s.replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,"&");
/** SEC "latest filings" Atom feed (8-K). items is null when the entry does not list them. */
export function parseCurrentFeed(xml:string):FeedEntry[]{
 const out:FeedEntry[]=[];
 for(const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)){
  const e=m[1],title=/<title>([\s\S]*?)<\/title>/.exec(e)?.[1]??"",summary=unescape(/<summary[^>]*>([\s\S]*?)<\/summary>/.exec(e)?.[1]??"");
  const cik=Number(/\((\d{10})\)/.exec(title)?.[1]),accession=/AccNo:<\/b>\s*([\d-]+)/.exec(summary)?.[1]??/accession-number=([\d-]+)/.exec(e)?.[1]??"";
  const filed=/Filed:<\/b>\s*(\d{4}-\d{2}-\d{2})/.exec(summary)?.[1]??"",updated=/<updated>([^<]+)<\/updated>/.exec(e)?.[1]??"";
  if(!Number.isFinite(cik)||!cik)continue;
  const items=[...summary.matchAll(/Item\s+(\d+\.\d{2})/g)].map(x=>x[1]);
  out.push({cik,accession,filed,updated,items:items.length?items:null});
 }
 return out;
}

export type SinceFlag={kind:"results"|"fall"|"day";label:string;detail:string;url?:string};
const pct=(v:number)=>(v>0?"+":v<0?"−":"")+Math.abs(v*100).toFixed(1)+"%";
const short=(iso:string)=>new Date(iso.slice(0,10)+"T12:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",timeZone:"UTC"});
/** Plain-English notes for one stock. Never a buy or sell instruction. */
export function sinceFlags(row:SinceRow|null|undefined):SinceFlag[]{
 if(!row)return [];
 const out:SinceFlag[]=[];
 const res=row.results[0];
 if(res)out.push({kind:"results",label:"Results "+short(res.date),detail:"Results filed with the SEC on "+short(res.date)+" (Form "+res.form+", Item 2.02), after this ranking was made. The rank will reflect them once the quarterly report is filed and the list updates.",url:res.url});
 if(row.worst&&row.worst.change<=BIG_FALL)out.push({kind:"day",label:pct(row.worst.change)+" on "+short(row.worst.day),detail:"Fell "+pct(row.worst.change).slice(1)+" in one day on "+short(row.worst.day)+", after this ranking was made."});
 if(row.change!=null&&row.change<=BIG_FALL)out.push({kind:"fall",label:pct(row.change)+" since rank",detail:"Down "+pct(row.change).slice(1)+" since the ranking date's close."});
 return out;
}

/** Estimated next earnings date from a company's own SEC filing history.
 * US companies file an 8-K with item 2.02 ("Results of Operations") when they release earnings.
 * The next date is estimated as the last release plus the company's usual gap (about 3 months).
 * It is an estimate, shown with "~", not an announced date. */
export type EarningsEstimate={last:string|null;next:string|null;basis:"8-K item 2.02"|"10-Q/10-K filings"|null;checkedAt:string;industry?:string|null};

const day=86400000;
const iso=(t:number)=>new Date(t).toISOString().slice(0,10);

type Recent={form?:unknown;filingDate?:unknown;items?:unknown};
export function earningsDates(submissions:unknown):{dates:string[];basis:EarningsEstimate["basis"]}{
 const r=((submissions as {filings?:{recent?:Recent}})?.filings?.recent)??{};
 const form=Array.isArray(r.form)?r.form:[],date=Array.isArray(r.filingDate)?r.filingDate:[],items=Array.isArray(r.items)?r.items:[];
 const pick=(test:(i:number)=>boolean)=>{
  const out:string[]=[];
  for(let i=0;i<form.length;i++){const d=date[i];if(typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&test(i))out.push(d);}
  // Newest first, at least 30 days apart (amended or duplicate filings collapse into one).
  const kept:string[]=[];
  for(const d of [...new Set(out)].sort().reverse())if(!kept.some(k=>Date.parse(k)-Date.parse(d)<30*day))kept.push(d);
  return kept;
 };
 const releases=pick(i=>form[i]==="8-K"&&typeof items[i]==="string"&&(items[i] as string).split(",").map(s=>s.trim()).includes("2.02"));
 if(releases.length)return {dates:releases,basis:"8-K item 2.02"};
 const reports=pick(i=>form[i]==="10-Q"||form[i]==="10-K");
 return {dates:reports,basis:reports.length?"10-Q/10-K filings":null};
}

export function estimateNextEarnings(submissions:unknown,now:Date):EarningsEstimate{
 const {dates,basis}=earningsDates(submissions),checkedAt=now.toISOString();
 const sic=(submissions as {sicDescription?:unknown})?.sicDescription,industry=typeof sic==="string"&&sic.trim()?sic.trim().slice(0,80):null;
 if(!dates.length)return {last:null,next:null,basis:null,checkedAt,industry};
 const last=dates[0],gaps:number[]=[];
 for(let i=0;i+1<dates.length&&gaps.length<4;i++)gaps.push((Date.parse(dates[i])-Date.parse(dates[i+1]))/day);
 const sorted=gaps.filter(g=>g>=75&&g<=105).sort((a,b)=>a-b);
 const gap=sorted.length?sorted[Math.floor(sorted.length/2)]:91;
 let next=Date.parse(last)+gap*day;
 // Already past and nothing new filed: still "due" for 3 weeks, then unknown.
 if(next<now.valueOf()-21*day)return {last,next:null,basis,checkedAt,industry};
 if(Date.parse(last)>now.valueOf())next=Date.parse(last);
 return {last,next:iso(next),basis,checkedAt,industry};
}

/** Plain words for the table. */
export function earningsLabel(e:Pick<EarningsEstimate,"next">|null|undefined,now:Date){
 if(!e?.next)return {text:"—",soon:false};
 const days=Math.round((Date.parse(e.next+"T12:00:00Z")-now.valueOf())/day);
 const date=new Date(e.next+"T12:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",timeZone:"UTC"});
 if(days<0)return {text:"Due now (~"+date+")",soon:true};
 return {text:"~"+date+(days<=14?" · in "+days+" day"+(days===1?"":"s"):""),soon:days<=7};
}

import type {MarketMover} from "./alpaca-movers";
import type {ChangeFact} from "../facts";
import {jumpFadeNote} from "../facts/mover-risk";
import {shortCompanyName} from "./company-name";

/** Report dates for the next few days, keyed by ticker. `announced` comes from the company, `estimate` from the calendar provider. */
export type EarningsSoon=Record<string,{date:string;kind:"announced"|"estimate"}>;
export type WhyHint={kind:"sec"|"news"|"none"|"unknown";detail:string};
export type WorthKnowingItem={
 key:string;kind:"tested"|"news"|"filing"|"down"|"fade"|"earnings";
 title:string;text:string;symbol?:string;link?:{href:string;label:string};
};

/** The fixed, tested warning that used to be the whole card. It stays first in the rotation. */
export const testedItem=(evidence:string):WorthKnowingItem=>({key:"tested",kind:"tested",title:"A big jump is a reason to wait, not to rush",text:evidence});

const move=(n:number)=>(n>0?"up ":"down ")+Math.abs(n).toFixed(1)+"%";
const day=(iso:string)=>{
 const d=new Date(iso+"T12:00:00Z");
 return Number.isFinite(d.valueOf())?new Intl.DateTimeFormat("en-GB",{timeZone:"UTC",weekday:"short",day:"numeric",month:"short"}).format(d):iso;
};
const name=(row:MarketMover)=>row.name&&row.name!==row.symbol?shortCompanyName(row.name):row.symbol;
const clip=(s:string,n=150)=>s.length>n?s.slice(0,n-1).trimEnd()+"…":s;

/** Usual traded value per day, from the saved volume facts. Null when unknown. */
export function usualDollars(row:MarketMover){
 const f=row.facts,vol=f?.volume?.status==="ok"?f.volume.value:row.volume;
 if(vol==null||!(vol>0)||!(row.price>0))return null;
 if(f?.normalDayVolume?.status==="ok"&&f.normalDayVolume.value)return vol/(f.normalDayVolume.value/100)*row.price;
 if(f?.relativeVolume?.status==="ok"&&f.relativeVolume.value)return vol/f.relativeVolume.value*row.price;
 return null;
}
const companyValue=(row:MarketMover)=>row.facts?.sharesOutstanding?.status==="ok"&&row.facts.sharesOutstanding.value&&row.price>0?row.facts.sharesOutstanding.value*row.price:null;

/**
 * Short notes about today's movers for the rotating Movers card, built only from data the page already has.
 * One note per stock, biggest moves first, at most `limit` notes after the tested warning.
 */
export function worthKnowing({movers,why={},strongDown=[],earnings={},evidence,limit=8}:{
 movers:readonly MarketMover[];why?:Record<string,WhyHint|undefined>;strongDown?:readonly string[];earnings?:EarningsSoon;evidence:string;limit?:number;
}):WorthKnowingItem[]{
 const down=new Set(strongDown),used=new Set<string>();
 const rows=[...movers].filter(row=>Number.isFinite(row.percentChange)&&row.percentChange!==0)
  .sort((a,b)=>Math.abs(b.percentChange)-Math.abs(a.percentChange)).slice(0,50);
 const per:Record<WorthKnowingItem["kind"],WorthKnowingItem[]>={tested:[],news:[],filing:[],down:[],fade:[],earnings:[]};
 for(const row of rows){
  if(used.has(row.symbol))continue;
  const who=name(row),tag=why[row.symbol];
  const headline=row.facts?.news?.status==="ok"?row.facts.news.links[0]?.title:tag?.kind==="news"?tag.detail.replace(/ \([^()]*UTC\).*$/,""):undefined;
  const filing=row.facts?.risk?.recent?.[0];
  const soon=earnings[row.symbol];
  const fade=row.percentChange>0?jumpFadeNote(row.percentChange,usualDollars(row),companyValue(row)):null;
  let item:WorthKnowingItem|null=null;
  if(down.has(row.symbol))item={key:"down:"+row.symbol,kind:"down",symbol:row.symbol,title:who+" is on Strong but down",
   text:who+" is "+move(row.percentChange)+" today. It is a strong company trading well below its 1-year high. One day's move does not show whether the fall is over.",
   link:{href:"/ranked?view=down",label:"See Strong but down"}};
  else if(soon)item={key:"earnings:"+row.symbol,kind:"earnings",symbol:row.symbol,title:who+" reports results soon",
   text:who+" is "+move(row.percentChange)+" today and reports results on "+day(soon.date)+(soon.kind==="estimate"?" (provider estimate)":"")+". Prices often swing again when results come out."};
  else if(headline)item={key:"news:"+row.symbol,kind:"news",symbol:row.symbol,title:"Why "+who+" is moving",
   text:who+" is "+move(row.percentChange)+". In the news: "+clip(headline)};
  else if(filing)item={key:"filing:"+row.symbol,kind:"filing",symbol:row.symbol,title:"A new filing from "+who,
   text:who+" is "+move(row.percentChange)+" and filed "+filing.label+" with the SEC on "+day(filing.date)+"."};
  else if(tag?.kind==="sec")item={key:"filing:"+row.symbol,kind:"filing",symbol:row.symbol,title:"A new filing from "+who,
   text:who+" is "+move(row.percentChange)+". "+clip(tag.detail)};
  else if(fade)item={key:"fade:"+row.symbol,kind:"fade",symbol:row.symbol,title:who+"'s jump may fade",
   text:who+" is "+move(row.percentChange)+" but usually trades little money. In our test, small stocks that jumped 20% or more did worse than similar stocks afterwards. An average, not a forecast."};
  if(item){per[item.kind].push(item);used.add(row.symbol);}
 }
 // Take turns between kinds so one kind of note does not fill the card.
 const order:WorthKnowingItem["kind"][]=["news","down","earnings","filing","fade"],out:WorthKnowingItem[]=[];
 for(let round=0;out.length<limit&&order.some(kind=>per[kind].length>round);round++)
  for(const kind of order){const next=per[kind][round];if(next&&out.length<limit)out.push(next);}
 return [testedItem(evidence),...out];
}

/** How today's biggest moves lean: how many of the largest moves are rises. */
export function moveLean(movers:readonly MarketMover[],count=20){
 const top=[...movers].filter(row=>Number.isFinite(row.percentChange)&&row.percentChange!==0)
  .sort((a,b)=>Math.abs(b.percentChange)-Math.abs(a.percentChange)).slice(0,count);
 return top.length?{up:top.filter(row=>row.percentChange>0).length,total:top.length}:null;
}

/** Best and worst sector by median change, from the saved listings. Null when fewer than two sectors are known. */
export function sectorEnds(sectors:Record<string,ChangeFact>|undefined){
 const known=Object.entries(sectors??{}).filter(([,f])=>f.status!=="unavailable"&&f.value!==null&&Number.isFinite(f.value))
  .sort((a,b)=>b[1].value!-a[1].value!);
 if(known.length<2)return null;
 const [lead,lag]=[known[0],known[known.length-1]];
 return {leading:{sector:lead[0],change:lead[1].value!,asOf:lead[1].asOf},lagging:{sector:lag[0],change:lag[1].value!,asOf:lag[1].asOf}};
}

/** Report dates in the next `days` calendar days (UTC), from today. Company-announced dates win over estimates. */
export function earningsSoon(rows:readonly {symbol:string;date:string;kind:"announced"|"estimate"}[],now:Date,days=7,max=3000):EarningsSoon{
 const start=now.toISOString().slice(0,10),end=new Date(now.valueOf()+days*86_400_000).toISOString().slice(0,10);
 const out:EarningsSoon={};let n=0;
 for(const row of [...rows].sort((a,b)=>a.kind===b.kind?0:a.kind==="announced"?-1:1)){
  if(n>=max)break;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(row.date)||row.date<start||row.date>end||out[row.symbol])continue;
  out[row.symbol]={date:row.date,kind:row.kind};n++;
 }
 return out;
}

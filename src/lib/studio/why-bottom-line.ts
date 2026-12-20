import type {WhyEvidence,WhyView} from "./why-view";

const percent=(value:string)=>Number(value.replace("−","-").slice(0,-1));
const join=(names:string[])=>names.length<2?names[0]??"":names.length===2?names.join(" and "):names.slice(0,-1).join(", ")+" and "+names.at(-1);
const labels:Record<string,string>={"S&P 500":"the S&P 500","Nasdaq-100 (QQQ)":"the Nasdaq-100","Semiconductors (SMH)":"the semiconductor ETF"};

/** Compare displayed, rounded returns only. Never infer a catalyst from correlation. */
function relativeStrength(view:WhyView,change:number){
 const rows=view.market.rows.filter(r=>Object.hasOwn(labels,r.name));
 const measured=rows.length?rows:view.market.rows.filter(r=>/^Industry peer [A-Z0-9.-]+$/.test(r.name));
 const groups=[{verb:"outperformed",names:[] as string[]},{verb:"underperformed",names:[] as string[]},{verb:"matched",names:[] as string[]}];
 for(const row of measured){
  const benchmark=percent(row.change);
  if(!Number.isFinite(benchmark))continue;
  groups[change>benchmark?0:change<benchmark?1:2].names.push(labels[row.name]??row.name.replace(/^Industry peer /,"industry peer "));
 }
 const parts=groups.filter(g=>g.names.length).map(g=>g.verb+" "+join(g.names)+(g.verb==="matched"?" at reported precision":""));
 return parts.length?"It "+join(parts)+".":"Comparable market returns were unavailable.";
}

function technicalContext(view:WhyView){
 const readings=view.technical.filter(r=>r.value!==null&&Number.isFinite(r.value));
 const get=(name:string)=>readings.find(r=>r.name===name);
 const isAverage=(r:ReturnType<typeof get>):r is WhyView["technical"][number]=>r!==undefined&&/^Price (above|below|at) average$/.test(r.interpretation);
 const short=["SMA 5","SMA 10","SMA 20"].map(get).filter(isAverage);
 const long=["SMA 50","SMA 200"].map(get).filter(isAverage);
 const status=(rows:typeof short)=>rows.length>=2?(rows.every(r=>r.tag.tone==="bullish")?"above":rows.every(r=>r.tag.tone==="bearish")?"below":rows.every(r=>r.tag.label==="Neutral")?"at":"mixed"):null;
 const s=status(short),l=status(long);
 let text:string;
 if(s&&l&&s!=="mixed"&&l!=="mixed"){
  text=s===l?"The latest daily close is "+s+" shorter- and longer-term averages":"The latest daily close is "+s+" shorter-term averages but "+l+" longer-term averages";
 }else if(s&&l)text="The latest daily moving-average readings are mixed";
 else if(s||l){
  const direction=s??l,term=s?"shorter":"longer";
  text=direction==="mixed"?"The latest daily "+term+"-term averages give mixed readings":"The latest daily close is "+direction+" the measured "+term+"-term averages";
  const other=s?long:short;
  if(other.length===1&&other[0].tag.tone!=="neutral")text+=", and "+(other[0].tag.tone==="bullish"?"above":"below")+" its "+other[0].name.slice(4)+"-day average";
 }else if(short.length+long.length>0){
  const r=[...short,...long][0];
  text="The latest daily close is "+(r.tag.tone==="bullish"?"above":r.tag.tone==="bearish"?"below":"at")+" its "+r.name.slice(4)+"-day average";
  if(short.length&&long.length){const other=long[0];text+=", and "+(other.tag.tone==="bullish"?"above":other.tag.tone==="bearish"?"below":"at")+" its "+other.name.slice(4)+"-day average";}
 }else if(get("MACD histogram")){
  const r=get("MACD histogram")!;
  text="Daily MACD is "+(r.value!>0?"above":r.value!<0?"below":"at")+" its signal line";
 }else if(get("MACD (12,26)")){
  const r=get("MACD (12,26)")!;
  text="Daily momentum has a "+(r.value!>0?"positive":r.value!<0?"negative":"neutral")+" MACD reading";
 }else if(get("RSI (14)")){
  const r=get("RSI (14)")!;
  text=r.tag.label==="Neutral"?"Daily momentum is in the neutral RSI range":"Daily RSI is in the "+r.tag.label.toLowerCase()+" range";
 }else if(get("ADX (14)")){
  text="Daily readings show a "+(get("ADX (14)")!.tag.label==="Strong trend"?"strong":"weak")+" trend, without indicating its direction";
 }else if(get("ATR %")||get("ATR (14)")){
  text="Daily volatility is measured, but direction is unclear";
 }else if(get("Relative volume (20d)")){
  text="Daily volume is "+(get("Relative volume (20d)")!.tag.label==="Elevated volume"?"above":get("Relative volume (20d)")!.tag.label==="Low volume"?"below":"near")+" its recent average";
 }else return "Daily technical direction is unavailable.";
 const volume=get("Relative volume (20d)")?.tag.label;
 if(!text.startsWith("Daily volume")&&(volume==="Elevated volume"||volume==="Low volume"))text+=", with "+(volume==="Elevated volume"?"elevated":"low")+" daily volume";
 return text+".";
}

/** Plain-language summary of already measured evidence. No additional requests or forecasts. */
export function whyBottomLine(view:WhyView,evidence:readonly WhyEvidence[]):string{
 const technical=technicalContext(view);
 if(view.move.change===null)return "The move could not be measured, so its cause and relative performance remain unconfirmed. "+technical;
 const change=percent(view.move.change);
 if(!Number.isFinite(change))return "The move could not be measured, so its cause and relative performance remain unconfirmed. "+technical;
 const price=evidence.find(e=>e.kind==="price")?.text??"";
 const period=price.includes("Completed session")?"in the completed session":price.includes("Regular session")?"in the delayed window":"in the measured window";
 const action=change>0?"rose "+Math.abs(change)+"%":change<0?"fell "+Math.abs(change)+"%":"was essentially flat";
 // The existing server refuses VERIFIED explanations. Only a cited, eligible cause can be described as possible.
 const ids=[...view.reason.body.matchAll(/\bE\d+\b/g)].map(m=>m[0]);
 const likely=view.reason.tag==="Likely reason"&&evidence.some(e=>ids.includes(e.id)&&e.cause&&(e.kind==="sec"||e.kind==="news")&&e.timing!=="old"&&e.timing!=="after");
 const cause=likely?"with a possible but unconfirmed catalyst":"with no verified catalyst";
 return "The stock "+action+" "+period+", "+cause+". "+relativeStrength(view,change)+" "+technical;
}

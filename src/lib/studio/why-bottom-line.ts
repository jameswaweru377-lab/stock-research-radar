import type {WhyEvidence,WhyView} from "./why-view";

const percent=(value:string)=>Number(value.replace("−","-").slice(0,-1));
// Editorial display thresholds, not a trading signal or a statistically validated rule.
// Returns are already rounded to one decimal and aligned by the evidence builder.
const MATERIAL_GAP_TENTHS=10;
const compare=(stock:number,benchmark:number)=>{const gap=Math.round(stock*10)-Math.round(benchmark*10);return gap>=MATERIAL_GAP_TENTHS?1:gap<=-MATERIAL_GAP_TENTHS?-1:0;};
type Comparison={direction:1|-1;target:string};
function relativeStrength(view:WhyView,change:number):string|null{
 const rows=view.market.rows.filter(r=>Number.isFinite(percent(r.change)));
 const broad=rows.filter(r=>r.name==="S&P 500"||r.name==="Nasdaq-100 (QQQ)");
 const comparisons:Comparison[]=[];
 const broadDirections=broad.map(r=>compare(change,percent(r.change)));
 if(broad.length===2&&broadDirections[0]!==0&&broadDirections[0]===broadDirections[1]){
  comparisons.push({direction:broadDirections[0],target:"the broader market"});
 }else{
  for(let i=0;i<broad.length;i++){
   const direction=broadDirections[i];
   if(direction!==0)comparisons.push({direction,target:broad[i].name==="S&P 500"?"the S&P 500":"the Nasdaq-100"});
  }
 }
 const sector=rows.find(r=>r.name==="Semiconductors (SMH)");
 if(sector){const direction=compare(change,percent(sector.change));if(direction!==0)comparisons.push({direction,target:"the chip-sector benchmark"});}
 if(!broad.length&&!sector){
  const peers=rows.filter(r=>/^Industry peer [A-Z0-9.-]+$/.test(r.name));
  const directions=peers.map(r=>compare(change,percent(r.change)));
  if(directions.length&&directions[0]!==0&&directions.every(d=>d===directions[0]))comparisons.push({direction:directions[0],target:peers.length===1?"the measured industry peer":"the measured industry peers"});
 }
 const up=comparisons.filter(c=>c.direction===1).map(c=>c.target),down=comparisons.filter(c=>c.direction===-1).map(c=>c.target);
 if(up.length&&down.length)return "beat "+up[0]+" but lagged "+down[0];
 const targets=up.length?up:down;
 if(!targets.length)return null;
 const target=targets.length>1&&targets.includes("the chip-sector benchmark")?(targets.includes("the broader market")?"both the broader market and chip-sector benchmark":targets[0]+" and the chip-sector benchmark"):targets[0];
 return (up.length?"outpaced ":"lagged ")+target;
}

function technicalContext(view:WhyView){
 const readings=view.technical.filter(r=>r.value!==null&&Number.isFinite(r.value));
 const get=(name:string)=>readings.find(r=>r.name===name);
 const averages=(names:string[])=>names.map(get).filter((r):r is WhyView["technical"][number]=>r!==undefined&&/^Price (above|below|at) average$/.test(r.interpretation));
 const short=averages(["SMA 5","SMA 10","SMA 20"]),long=averages(["SMA 50","SMA 200"]);
 const stance=(rows:typeof short)=>rows.length>=2?(rows.every(r=>r.tag.tone==="bullish")?"above":rows.every(r=>r.tag.tone==="bearish")?"below":rows.every(r=>r.tag.label==="Neutral")?"at":"mixed"):null;
 const s=stance(short),l=stance(long);
 const rsi=get("RSI (14)")?.tag.label,macd=get("MACD histogram"),volume=get("Relative volume (20d)")?.tag.label;
 const flat=view.move.change!==null&&Math.abs(percent(view.move.change))<=0.3;
 const volumeDetail=volume==="Elevated volume"?"with heavier-than-usual volume on the latest completed day":volume==="Low volume"?"with lighter-than-usual volume on the latest completed day":null;
 let text:string;
 if(flat&&(rsi==="Oversold"||rsi==="Overbought"))text=rsi==="Oversold"?"Daily momentum is stretched to the downside, but that alone does not show that a recovery has started":"Daily momentum is stretched to the upside, but that alone does not show that a reversal is near";
 else if(s==="above"&&l==="below")text="The latest daily readings point to shorter-term strength, although the price remains below its longer-term averages";
 else if(s==="below"&&l==="above")text="Recent daily readings show near-term weakness, even though the price remains above its longer-term averages";
 else if(s==="above"&&l==="above")text="The latest daily close sits above both shorter- and longer-term averages, a broadly positive technical picture";
 else if(s==="below"&&l==="below")text="The latest daily close sits below both shorter- and longer-term averages, leaving the technical picture broadly weak";
 else if(s&&l)text=s==="at"&&l==="at"?"The latest daily close sits at its measured averages, with little directional guidance from those readings":"The latest daily averages give conflicting or neutral signals, so they do not point to a clear overall direction";
 else if(s||l){
  const direction=s??l,term=s?"shorter":"longer";
  text=direction==="mixed"?"The latest daily "+term+"-term averages give mixed signals, with too little evidence for a broad trend assessment": "The latest daily close is "+direction+" the measured "+term+"-term averages, but the wider technical picture is incomplete";
  const other=s?long:short;
  if(other.length===1&&direction!=="mixed")text="The latest daily close is "+direction+" "+term+"-term averages and "+(other[0].tag.tone==="bullish"?"above":other[0].tag.tone==="bearish"?"below":"at")+" its measured "+(s?"longer":"shorter")+"-term average";
 }else if(rsi==="Oversold"||rsi==="Overbought")text=rsi==="Oversold"?"Daily momentum is stretched to the downside, but that alone does not show that a recovery has started":"Daily momentum is stretched to the upside, but that alone does not show that a reversal is near";
 else if(macd)text=macd.value!>0?"Daily MACD sits above its signal line, a positive momentum reading rather than proof of a lasting turnaround":macd.value!<0?"Daily MACD sits below its signal line, reflecting weaker momentum without establishing a broader downtrend":"Daily MACD is level with its signal line, offering little evidence of a clear momentum advantage";
 else if(short.length+long.length){
  const r=[...short,...long][0],direction=(r.tag.tone==="bullish"?"above":r.tag.tone==="bearish"?"below":"at");
  const other=short.length&&long.length?long[0]:null;
  text=other?"The latest daily close is "+direction+" a shorter-term average and "+(other.tag.tone==="bullish"?"above":other.tag.tone==="bearish"?"below":"at")+" a longer-term average":"The latest daily close is "+direction+" its measured "+(short.length?"shorter":"longer")+"-term average, but other moving-average evidence is limited";
 }else if(rsi==="Neutral")text="Daily momentum sits in the neutral range, with too little other directional evidence to assess the broader technical picture";
 else if(get("MACD (12,26)"))text="Daily momentum shows a "+(get("MACD (12,26)")!.value!>0?"positive":get("MACD (12,26)")!.value!<0?"negative":"neutral")+" reading, but the available indicators do not establish the wider trend";
 else if(get("ADX (14)"))text="The daily readings indicate a "+(get("ADX (14)")!.tag.label==="Strong trend"?"strong":"weak")+" trend, without establishing which direction it is moving";
 else if(get("ATR %")||get("ATR (14)"))text="Daily price swings can be measured, but the available indicators do not establish a clear direction";
 else if(get("Relative volume (20d)"))return {text:"The latest completed day traded "+(volume==="Elevated volume"?"heavily":volume==="Low volume"?"lightly":"near its usual volume")+", but there is not enough technical evidence to assess direction",volumeDetail:null};
 else return {text:"There is not enough completed daily technical data to assess the balance of momentum or longer-term strength",volumeDetail:null};
 return {text,volumeDetail};
}

/** Pick the strongest supported story, never treat correlation, oversold RSI or volume as a cause or prediction. */
export function whyBottomLine(view:WhyView,evidence:readonly WhyEvidence[]):string{
 const technical=technicalContext(view);
 const change=view.move.change===null?NaN:percent(view.move.change);
 let first:string;
 if(!Number.isFinite(change)){
  first="The price move could not be measured, so there is no reliable basis for attributing it or comparing its performance";
 }else{
  const price=evidence.find(e=>e.kind==="price")?.text??"";
  const period=price.includes("Completed session")?"session":"observed window";
  const action=change>0.3?(change>=2?"a solid advance":"a modest gain"):change< -0.3?(change<=-2?"a sharp decline":"a modest pullback"):"little net price movement";
  const relative=relativeStrength(view,change);
  const ids=[...view.reason.body.matchAll(/\bE\d+\b/g)].map(m=>m[0]);
  const eligible=evidence.filter(e=>ids.includes(e.id)&&e.cause&&(e.kind==="sec"||e.kind==="news")&&e.timing!=="old"&&e.timing!=="after");
  const likely=view.reason.tag==="Likely reason"&&eligible.length>0;
  if(likely){
   const topic=eligible.some(e=>e.kind==="news"&&/\b(earnings|guidance|quarterly results)\b/i.test(e.text))?"Earnings-related news":eligible.some(e=>e.kind==="news")?"Company news":"A company filing";
   first=topic+" may help explain "+action+" in the "+period+", though its impact remains unconfirmed";
   if(relative)first+=", and the stock "+relative;
  }else if(relative){
   const reaction=Math.abs(change)<=0.3?"despite barely moving":change>0?(change>=2?"with a solid "+(period==="session"?"gain on the day":"gain in the observed window"):"while edging higher"):(change<=-2?"during a sharp decline":"while pulling back");
   first="Shares "+relative+" "+reaction+", though the cause remains unconfirmed";
  }else if(Math.abs(change)<=0.3){
   first="There was little net price movement in the "+period+", and the available evidence does not identify a clear catalyst";
  }else if(change>0){
   first=(change>=2?"A solid advance":"A modest gain")+" marked the "+period+", although the reason behind the rise has not been confirmed";
  }else{
   first=(change<=-2?"The sharp decline":"The modest pullback")+" stands out in the "+period+", with no verified evidence explaining what drove it";
  }
 }
 const base=first+". "+technical.text+".";
 const withVolume=technical.volumeDetail?first+". "+technical.text+", "+technical.volumeDetail+".":base;
 // Prefer the two core observations if the optional volume context would make this too long.
 if(withVolume.split(/\s+/).length<=50)return withVolume;
 if(base.split(/\s+/).length<=50)return base;
 // Long mixed comparisons are secondary to the catalyst and technical posture.
 const concise=first.split(", and the stock ")[0]+". "+technical.text+".";
 return concise;
}

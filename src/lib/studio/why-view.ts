/** Turns a Why-is-it-moving answer and its evidence into the pieces the card draws. Display only; no new facts. */
export type WhyEvidence={id:string;kind:string;text:string;at?:string;url?:string;timing?:"before"|"during"|"after"|"old";cause?:boolean;metric?:string;value?:number|null;unit?:"USD"|"index"|"%"|"ratio";interpretation?:string;source?:string};
type TechnicalTag={label:string;tone:"bullish"|"bearish"|"neutral"|"context"};
function technicalTag(name:string,value:number|null,interpretation:string):TechnicalTag{
 const tag=(label:string,tone:TechnicalTag["tone"]="neutral"):TechnicalTag=>({label,tone});
 if(value===null||!Number.isFinite(value))return tag("Unavailable");
 const direction=(sign:number,up:string,down:string,flat:string)=>sign>0?tag(up,"bullish"):sign<0?tag(down,"bearish"):tag(flat);
 if(/^(SMA|EMA) \d+$/.test(name)){
  if(interpretation==="Price above average")return tag("Bullish","bullish");
  if(interpretation==="Price below average")return tag("Bearish","bearish");
  return tag("Neutral");
 }
 if(name==="MACD (12,26)")return direction(value,"Bullish","Bearish","Neutral");
 if(name==="MACD histogram")return direction(value,"Above signal","Below signal","At signal");
 if(name==="RSI (14)")return value>=70?tag("Overbought","context"):value<=30?tag("Oversold","context"):tag("Neutral");
 if(name==="ADX (14)")return tag(value>=25?"Strong trend":"Weak trend","context");
 if(name==="ATR (14)"||name==="ATR %")return tag("Volatility","context");
 if(name==="Relative volume (20d)")return tag(value>=1.5?"Elevated volume":value<=0.7?"Low volume":"Normal volume","context");
 if(name==="MACD signal (9)")return tag("Reference","context");
 return tag("Context","context");
}
export type Tone="neutral"|"ok"|"warn"|"info";
export type WhyView={
 move:{tag:string;tone:Tone;body:string;change:string|null;direction:"up"|"down"|"flat"|"unknown"};
 reason:{tag:string;tone:Tone;body:string};
 market:{tag:string;body:string;rows:{name:string;change:string;direction:"up"|"down"|"flat"}[]};
 coverage:{label:string;state:"ok"|"fail"|"skip"}[];
 timeline:{id:string;time:string;title:string;source:string;url?:string;chip:string;dim:boolean;live:boolean}[];
 technical:{id:string;name:string;value:number|null;unit:string;interpretation:string;source:string;tag:TechnicalTag}[];
 technicalGroups:{label:string;items:WhyView["technical"]}[];
 flag:string|null;
};
const line=(lines:string[],name:string)=>{const l=lines.find(x=>x.startsWith(name+":"));return l?l.slice(name.length+1).trim():"";};
const pctPattern=/^[+−-]?\d+(?:\.\d+)?%$/;
const pctDirection=(change:string):"up"|"down"|"flat"=>{const n=Number(change.replace("−","-").slice(0,-1));return n>0?"up":n<0?"down":"flat";};
function groupTechnical(technical:WhyView["technical"]):WhyView["technicalGroups"]{
 const groups:WhyView["technicalGroups"]=[{label:"Moving averages",items:[]},{label:"Momentum",items:[]},{label:"Trend & volatility",items:[]},{label:"Other technical readings",items:[]}];
 for(const item of technical){
  const index=/^(SMA|EMA) \d+$/.test(item.name)?0:/^(RSI|MACD)(?:\s|$)/.test(item.name)?1:/^(ADX|ATR|Relative volume)(?:\s|$)/.test(item.name)?2:3;
  groups[index].items.push(item);
 }
 return groups.filter(group=>group.items.length>0);
}
const chipFor:Record<string,string>={before:"Before the move",during:"During the move",after:"After the move",old:"Too old"};
export function whyView(answer:string,evidence:readonly WhyEvidence[]):WhyView{
 const lines=answer.split("\n"),moveText=line(lines,"Move"),reasonText=line(lines,"Reason"),flag=line(lines,"Flag")||null;
 const unmeasured=/could not be measured|not enough/i.test(moveText);
 const price=evidence.find(e=>e.kind==="price")?.text.match(/^Price: ([+−-]?\d+(?:\.\d+)?%)\s/);
 const change=!unmeasured&&price&&pctPattern.test(price[1])?price[1]:null;
 const direction=change?pctDirection(change):"unknown" as const;
 const move={change,direction,tag:unmeasured?"Not measured":"Measured",tone:(unmeasured?"neutral":"ok") as Tone,body:moveText?moveText[0].toUpperCase()+moveText.slice(1):"No move line."};
 const found=/^(LIKELY|VERIFIED)\s*-\s*(.*)$/s.exec(reasonText);
 const reason=found?{tag:found[1]==="VERIFIED"?"Verified reason":"Likely reason",tone:"info" as Tone,body:found[2]}:{tag:"No verified reason",tone:"warn" as Tone,body:"No verified catalyst for this measured window. Check the evidence below."};
 const markets=evidence.filter(e=>e.kind==="market");
 const readMarket=(e:WhyEvidence)=>/^Market: (.+?) changed (\S+) over/.exec(e.text);
 const names=markets.map(readMarket).filter(m=>m!==null);
 const rows=names.filter(m=>pctPattern.test(m[2])).map(m=>({name:m[1].replace(/^the /i,"").replace(" (SPY)",""),change:m[2],direction:pctDirection(m[2])}));
 const marketView={rows,tag:names.length?names.map(m=>m[1].replace(/^the /i,"").replace(" (SPY)","")+" · "+m[2]).join(" | "):"Market · not measured",body:names.length?"Benchmarks over the same observed window. "+evidence.filter(e=>e.kind==="note"&&e.text.startsWith("Market:")).map(e=>e.text).join(" "):"Comparable market data could not be measured."};
 const has=(kind:string)=>evidence.some(e=>e.kind===kind);
 const failed=(prefix:string)=>evidence.some(e=>e.kind==="note"&&e.text.startsWith(prefix));
 const check=(label:string,ok:boolean)=>({label:ok?label:label+" · could not check",state:(ok?"ok":"fail") as "ok"|"fail"});
 const coverage=[
  check("News",has("news")&&!failed("News feed:")),
  check("SEC filings",has("sec")&&!failed("SEC filings:")),
  check("Price data",has("price")),
  check("Market benchmarks",has("market")),
  {label:!has("technical")?"Technical analysis · could not check":evidence.filter(e=>e.kind==="technical"&&e.value!==null).length===0?"Technical analysis · insufficient history":evidence.some(e=>e.kind==="technical"&&e.value===null)?"Technical analysis · partial":"Technical analysis",state:!has("technical")||evidence.filter(e=>e.kind==="technical"&&e.value!==null).length===0?"fail" as const:"ok" as const},
  {label:"Trading halts · not checked",state:"skip" as const},{label:markets.some(e=>e.text.startsWith("Market: Industry peer "))?"Industry peers":"Similar stocks · not measured",state:markets.some(e=>e.text.startsWith("Market: Industry peer "))?"ok" as const:"skip" as const},
 ];
 const et=/^News (\d\d:\d\d) ET \((.*?)\): "(.*)" - /s;
 const technical=evidence.filter(e=>e.kind==="technical").map(e=>({id:e.id,name:e.metric??e.text,value:e.value??null,unit:e.unit??"index",interpretation:e.interpretation??"",source:e.source??"",tag:technicalTag(e.metric??e.text,e.value??null,e.interpretation??"")}));
 const timeline=evidence.filter(e=>e.kind==="news"&&e.at||e.kind==="sec"&&e.cause).map(e=>{
  if(e.kind==="sec")return {id:e.id,time:e.at??"",title:e.text.replace(/ \(filing date only.*$/,""),source:"SEC",chip:"Recent filing",dim:false,live:true};
  const m=et.exec(e.text),timing=e.timing;
  return {id:e.id,time:m?m[1]+" ET":"",title:m?m[3]:e.text,source:m?m[2]:"",url:e.url&&/^https:\/\//i.test(e.url)?e.url:undefined,chip:timing?chipFor[timing]:"Not timed",dim:timing==="old"||timing==="after",live:timing==="before"||timing==="during"};
 });
 return {move,reason,market:marketView,coverage,timeline,technical,technicalGroups:groupTechnical(technical),flag};
}


/** Turns a Why-is-it-moving answer and its evidence into the pieces the card draws. Display only; no new facts. */
export type WhyEvidence={id:string;kind:string;text:string;at?:string;timing?:"before"|"during"|"after"|"old";cause?:boolean};
export type Tone="neutral"|"ok"|"warn"|"info";
export type WhyView={
 move:{tag:string;tone:Tone;body:string};
 reason:{tag:string;tone:Tone;body:string};
 market:{tag:string;body:string};
 coverage:{label:string;state:"ok"|"fail"|"skip"}[];
 timeline:{id:string;time:string;title:string;source:string;chip:string;dim:boolean;live:boolean}[];
 flag:string|null;
};
const line=(lines:string[],name:string)=>{const l=lines.find(x=>x.startsWith(name+":"));return l?l.slice(name.length+1).trim():"";};
const chipFor:Record<string,string>={before:"Before the move",during:"During the move",after:"After the move",old:"Too old"};
export function whyView(answer:string,evidence:readonly WhyEvidence[]):WhyView{
 const lines=answer.split("\n"),moveText=line(lines,"Move"),reasonText=line(lines,"Reason"),flag=line(lines,"Flag")||null;
 const unmeasured=/could not be measured|not enough/i.test(moveText);
 const move={tag:unmeasured?"Not measured":"Measured",tone:(unmeasured?"neutral":"ok") as Tone,body:moveText?moveText[0].toUpperCase()+moveText.slice(1):"No move line."};
 const found=/^(LIKELY|VERIFIED)\s*-\s*(.*)$/s.exec(reasonText);
 const reason=found?{tag:found[1]==="VERIFIED"?"Verified reason":"Likely reason",tone:"info" as Tone,body:found[2]}:{tag:"No verified reason",tone:"warn" as Tone,body:"No filing or news we could check explains a move right now."};
 const market=evidence.find(e=>e.kind==="market"),spy=market?/changed (\S+) over/.exec(market.text)?.[1]:null;
 const marketView={tag:"S&P 500 · "+(spy??"not measured"),body:spy?"The S&P 500 over the same hour, for comparison.":"The market hour could not be measured."};
 const has=(kind:string)=>evidence.some(e=>e.kind===kind);
 const failed=(prefix:string)=>evidence.some(e=>e.kind==="note"&&e.text.startsWith(prefix));
 const check=(label:string,ok:boolean)=>({label:ok?label:label+" · could not check",state:(ok?"ok":"fail") as "ok"|"fail"});
 const coverage=[
  check("News",has("news")&&!failed("News feed:")),
  check("SEC filings",has("sec")&&!failed("SEC filings:")),
  check("Price data",has("price")),
  check("S&P 500",has("market")),
  {label:"Trading halts · not checked",state:"skip" as const},{label:"Similar stocks · not checked",state:"skip" as const},
 ];
 const et=/^News (\d\d:\d\d) ET \((.*?)\): "(.*)" - /s;
 const timeline=evidence.filter(e=>e.kind==="news"&&e.at||e.kind==="sec"&&e.cause).map(e=>{
  if(e.kind==="sec")return {id:e.id,time:e.at??"",title:e.text.replace(/ \(filing date only.*$/,""),source:"SEC",chip:"Recent filing",dim:false,live:true};
  const m=et.exec(e.text),timing=e.timing;
  return {id:e.id,time:m?m[1]+" ET":"",title:m?m[3]:e.text,source:m?m[2]:"",chip:timing?chipFor[timing]:"Not timed",dim:timing==="old"||timing==="after",live:timing==="before"||timing==="during"};
 });
 return {move,reason,market:marketView,coverage,timeline,flag};
}

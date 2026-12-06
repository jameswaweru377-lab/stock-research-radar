export const alertStorageKey="radar.chart.price-alerts.v1";
export const alertEvent="radar:chart-price-alerts";
export type AlertDirection="either"|"above"|"below";
export type Observation={price:number;asOf:string;source:string};
export type PriceAlert={id:string;symbol:string;level:number;direction:AlertDirection;createdAt:string;previous?:Observation;triggered?:Observation};
const finitePrice=(p:unknown):p is number=>typeof p==="number"&&Number.isFinite(p)&&p>0;
const timestamp=(s:unknown):s is string=>typeof s==="string"&&Number.isFinite(Date.parse(s));
const observation=(v:unknown):v is Observation=>!!v&&typeof v==="object"&&finitePrice((v as Observation).price)&&timestamp((v as Observation).asOf)&&typeof (v as Observation).source==="string";
export function parsePriceAlerts(raw:string):PriceAlert[]{
 try{const data:unknown=JSON.parse(raw);if(!Array.isArray(data))return [];
 return data.filter((r):r is PriceAlert=>!!r&&typeof r.id==="string"&&typeof r.symbol==="string"&&/^[A-Z][A-Z0-9./-]{0,20}$/.test(r.symbol)&&finitePrice(r.level)&&["either","above","below"].includes(r.direction)&&timestamp(r.createdAt)&&(!r.previous||observation(r.previous))&&(!r.triggered||observation(r.triggered))).slice(0,50);
 }catch{return [];}
}
/** Evaluate only new, recent observations of the selected symbol's executed trade feed. */
export function evaluatePriceAlerts(rules:PriceAlert[],symbol:string,sample:Observation,now:number):PriceAlert[]{
 const t=Date.parse(sample.asOf);
 if(!observation(sample)||!Number.isFinite(now)||t>now+5000||now-t>30000)return rules;
 let changed=false;
 const next=rules.map(rule=>{
  if(rule.symbol!==symbol||rule.triggered||t<Date.parse(rule.createdAt)||rule.previous&&t<=Date.parse(rule.previous.asOf))return rule;
  const previous=rule.previous;
  const comparable=previous&&previous.source===sample.source&&t-Date.parse(previous.asOf)<=30000;
  const up=comparable&&previous.price<rule.level&&sample.price>=rule.level;
  const down=comparable&&previous.price>rule.level&&sample.price<=rule.level;
  changed=true;
  return {...rule,previous:sample,...((rule.direction!=="below"&&up)||(rule.direction!=="above"&&down)?{triggered:sample}:{})};
 });
 return changed?next:rules;
}
export function readAlertSnapshot(){try{return JSON.stringify(parsePriceAlerts(localStorage.getItem(alertStorageKey)??"[]"));}catch{return "[]";}}
export function saveAlerts(rules:PriceAlert[]){try{localStorage.setItem(alertStorageKey,JSON.stringify(rules.slice(0,50)));window.dispatchEvent(new Event(alertEvent));return true;}catch{return false;}}
export function subscribeAlerts(fn:()=>void){window.addEventListener(alertEvent,fn);const storage=(event:StorageEvent)=>{if(event.key===alertStorageKey||event.key===null)fn();};window.addEventListener("storage",storage);return()=>{window.removeEventListener(alertEvent,fn);window.removeEventListener("storage",storage);};}

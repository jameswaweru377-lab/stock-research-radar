import type {AccountingQualityEvidence,AccountingQualityObservation} from "../sec/accounting-quality";
const preferred=["annualDilutedEpsGrowth","freeCashFlowMargin","returnOnEquity","returnOnAssets","operatingCashConversion","researchIntensity","stockCompensationIntensity","weightedBasicShareGrowth","dividendPayoutRatio"];
const date=(v:string|null)=>typeof v==="string"&&Number.isFinite(Date.parse(v));
const order=(metric:string)=>preferred.includes(metric)?preferred.indexOf(metric):preferred.length;
export function accountingHighlights(evidence:AccountingQualityEvidence|undefined){
  if(!evidence||!Array.isArray(evidence.observations)||!Array.isArray(evidence.unavailable)||!date(evidence.retrievedAt))return null;
  const seen=new Set<string>();
  const observations:AccountingQualityObservation[]=evidence.status==="unavailable"?[]:evidence.observations.filter(o=>{
    if(!o||typeof o.metric!=="string"||seen.has(o.metric)||!Number.isFinite(o.value)||!date(o.periodEnd)||!date(o.filed)||
      Date.parse(o.periodEnd)>Date.parse(o.filed)||Date.parse(o.filed)>Date.parse(evidence.retrievedAt)||!["percent","x","days"].includes(o.unit))return false;
    seen.add(o.metric);return true;
  });
  const total=new Set([...evidence.observations.map(o=>o.metric),...evidence.unavailable.map(o=>o.metric)]).size;
  return {available:observations.length,total,observations:observations.sort((a,b)=>order(a.metric)-order(b.metric))};
}
export function accountingValue(observation:Pick<AccountingQualityObservation,"unit"|"value">){
  return !Number.isFinite(observation.value)?"Unavailable":observation.unit==="percent"?observation.value.toFixed(1)+"%":observation.unit==="x"?observation.value.toFixed(2)+"x":observation.value.toFixed(1)+" days";
}

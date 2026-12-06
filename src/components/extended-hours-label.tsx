import type {ExtendedHoursReading} from "../lib/market/extended-hours";
import {extendedLabel} from "../lib/market/stock-chart-session";
import {displayPrice,signedValue} from "./symbol-research";
export function ExtendedHoursLabel({reading,close}:{reading:ExtendedHoursReading|null;close:number|null|undefined}){
 const obs=reading?.observation;
 if(!obs||!close||!Number.isFinite(close)||close<=0)return null;
 const change=(obs.price/close-1)*100;
 return <div className="radar-extended-hours-label" title={reading.source+" · "+obs.timestamp+" · compared with official regular-session close"}><span>{extendedLabel(obs.phase)}</span> <strong>{displayPrice(obs.price)}</strong> <span>{signedValue(change,"%")}</span> <small>{new Date(obs.timestamp).toLocaleString("en-GB",{timeZone:"Africa/Nairobi",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"})} EAT · delayed SIP</small></div>;
}

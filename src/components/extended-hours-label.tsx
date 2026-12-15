import {extendedReadingIsCurrent,type ExtendedHoursReading} from "../lib/market/extended-hours";
import {extendedLabel} from "../lib/market/stock-chart-session";
import {displayPrice,signedValue} from "./symbol-research";
import styles from "./overview-chart-design.module.css";
export function ExtendedHoursLabel({reading,close,overview=false}:{reading:ExtendedHoursReading|null;close:number|null|undefined;overview?:boolean}){
 const obs=reading?.observation;
 if(!obs||!close||!Number.isFinite(close)||close<=0||!extendedReadingIsCurrent(obs))return null;
 const change=(obs.price/close-1)*100;
 return <div className={overview?styles.extended:"radar-extended-hours-label"} title={reading.source+" · "+obs.timestamp+" · compared with official regular-session close"}><span>{extendedLabel(obs.phase)}{overview?":":""}</span> <strong>{displayPrice(obs.price)}</strong> <span>{overview&&signedValue(obs.price-close)+" ("}{signedValue(change,"%")}{overview&&")"}</span> <small>{new Date(obs.timestamp).toLocaleString("en-GB",{timeZone:"Africa/Nairobi",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"})} EAT · delayed SIP</small></div>;
}

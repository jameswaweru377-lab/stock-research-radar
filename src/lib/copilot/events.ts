import {getCuratedUpcomingEvents} from "../sec/events";
export type CopilotEvent={title:string;at:string;source:string;url:string;tentative?:boolean};
const cpi="https://www.bls.gov/schedule/news_release/cpi.htm",jobs="https://www.bls.gov/schedule/news_release/empsit.htm",fed="https://www.federalreserve.gov/newsevents/pressreleases/monetary20261112a.htm";
// Official schedules checked 2026-12-06; finite dated snapshot, not inferred recurring dates.
export const scheduleChecked="2026-12-06";
export const scheduleThrough="2027-12-10";
const ny=new Intl.DateTimeFormat("en-GB",{timeZone:"America/New_York",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
export function easternInstant(date:string,clock:string){
 let t=Date.parse(date+"T"+clock+":00Z");
 // Start with UTC noon-equivalent and resolve Eastern offset (including DST).
 for(let i=0;i<2;i++){const p=Object.fromEntries(ny.formatToParts(new Date(t)).map(x=>[x.type,x.value]));let delta=Number(clock.slice(0,2))*60+Number(clock.slice(3))-Number(p.hour)*60-Number(p.minute);if(delta>720)delta-=1440;if(delta< -720)delta+=1440;t+=delta*60000;}
 return new Date(t).toISOString();
}
const dates=(title:string,source:string,url:string,clock:string,days:string[],tentative=false):CopilotEvent[]=>days.map(day=>({title,source,url,at:easternInstant(day,clock),tentative}));
/** Every dated US economy event in the checked official schedules. */
export const macroEvents=[
 ...dates("US inflation (CPI)","BLS",cpi,"08:30",["2026-12-10","2027-01-13","2027-02-11","2027-03-10","2027-04-13","2027-05-12","2027-06-10","2027-07-14","2027-08-11","2027-09-14","2027-10-14","2027-11-10","2027-12-10"]),
 ...dates("US jobs report","BLS",jobs,"08:30",["2027-01-08","2027-02-05","2027-03-05","2027-04-02","2027-05-07","2027-06-04","2027-07-02","2027-08-06","2027-09-03","2027-10-08","2027-11-05","2027-12-03"]),
 ...dates("Fed interest rate decision","Federal Reserve","https://www.federalreserve.gov/newsevents/2026-december.htm","14:00",["2026-12-09"]),
 ...dates("Fed interest rate decision (tentative)","Federal Reserve",fed,"14:00",["2027-01-27","2027-03-17","2027-04-28","2027-06-09","2027-07-28","2027-09-15","2027-11-17"],true),
];
export function upcomingEvents(symbol:string,now:Date){
 const issuer=getCuratedUpcomingEvents(symbol,now).filter(e=>e.kind.toLowerCase().includes("earnings")).map(e=>({title:e.title,at:e.scheduledAt,source:"Official issuer",url:e.url}));
 return [...macroEvents,...issuer].filter(e=>Date.parse(e.at)>=now.valueOf()-15*60000&&Date.parse(e.at)<=now.valueOf()+45*86400000).sort((a,b)=>a.at.localeCompare(b.at)).slice(0,12);
}
export function eventWarning(events:CopilotEvent[],now:number){
 const event=events.find(e=>Date.parse(e.at)>=now-15*60000&&Date.parse(e.at)<=now+15*60000);
 if(!event)return null;
 const minutes=Math.ceil((Date.parse(event.at)-now)/60000);
 return minutes>0?"Big news in "+minutes+" min, swings likely":minutes===0?"Big news now, swings likely":"Big news just released, swings likely";
}
export const eatTime=(at:string)=>new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",dateStyle:"medium",timeStyle:"short"}).format(new Date(at))+" EAT";

import {marketHolidays,marketEarlyCloses,marketSessionDate} from "../studio/market-session";
// NYSE Group holiday releases for 2020–22, 2022–24, 2023–25 and the Carter closure (see research notes).
const closures=new Set([...marketHolidays.map(x=>x.date),...
 `2020-01-01 2020-01-20 2020-02-17 2020-04-10 2020-05-25 2020-07-03 2020-09-07 2020-11-26 2020-12-25
 2021-01-01 2021-01-18 2021-02-15 2021-04-02 2021-05-31 2021-07-05 2021-09-06 2021-11-25 2021-12-24
 2022-01-17 2022-02-21 2022-04-15 2022-05-30 2022-06-20 2022-07-04 2022-09-05 2022-11-24 2022-12-26
 2023-01-02 2023-01-16 2023-02-20 2023-04-07 2023-05-29 2023-06-19 2023-07-04 2023-09-04 2023-11-23 2023-12-25
 2024-01-01 2024-01-15 2024-02-19 2024-03-29 2024-05-27 2024-06-19 2024-07-04 2024-09-02 2024-11-28 2024-12-25
 2025-01-01 2025-01-09 2025-01-20 2025-02-17 2025-04-18 2025-05-26 2025-06-19 2025-07-04 2025-09-01 2025-11-27 2025-12-25`.split(/\s+/)]);
const early=new Set([...marketEarlyCloses,..."2020-11-27 2020-12-24 2021-11-26 2022-11-25 2023-07-03 2023-11-24 2024-07-03 2024-11-29 2024-12-24 2025-07-03 2025-11-28 2025-12-24".split(" ")]);
export function isResearchSession(day:string){
 const t=new Date(day+"T12:00Z");
 return day>="2020-01-01"&&day<="2028-12-31"&&Number.isFinite(+t)&&t.toISOString().slice(0,10)===day&&t.getUTCDay()%6!==0&&!closures.has(day);
}
export function researchSessions(first:string,last:string){
 const days:string[]=[];
 if(first<"2020-01-01"||last>"2028-12-31")return days;
 for(let t=Date.parse(first);t<=Date.parse(last)&&t<=Date.parse(first)+3300*86400000;t+=86400000){
  const d=new Date(t).toISOString().slice(0,10);if(isResearchSession(d))days.push(d);
 }
 return days;
}
const clock=new Intl.DateTimeFormat("en-GB",{timeZone:"America/New_York",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
export function completedSessionCutoff(asOf:string){
 const instant=new Date(asOf);
 if(!Number.isFinite(+instant)||!/(Z|[+-]\d\d:\d\d)$/.test(asOf))return null;
 const day=marketSessionDate(instant);
 if(!day||day<"2020-01-01"||day>"2028-12-31")return null;
 const before=clock.format(instant)<(early.has(day)?"13:00":"16:00");
 return new Date(Date.parse(day)-(before?86400000:0)).toISOString().slice(0,10);
}

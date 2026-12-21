// NYSE published regular-session calendar, 2026–2028. NYSE has not published later years: when it does, add them and raise LAST_YEAR; until then every date after LAST_YEAR reads as closed. See https://www.nyse.com/trade/hours-calendars
const FIRST_YEAR=2026,LAST_YEAR=2028;
const holidays=new Set(['2026-01-01','2026-01-19','2026-02-16','2026-04-03','2026-05-25','2026-06-19','2026-07-03','2026-09-07','2026-11-26','2026-12-25','2027-01-01','2027-01-18','2027-02-15','2027-03-26','2027-05-31','2027-06-18','2027-07-05','2027-09-06','2027-11-25','2027-12-24','2028-01-17','2028-02-21','2028-04-14','2028-05-29','2028-06-19','2028-07-04','2028-09-04','2028-11-23','2028-12-25']);
const holidayNames:Record<string,string>={"02":"Presidents’ Day","03":"Good Friday","04":"Good Friday","05":"Memorial Day","06":"Juneteenth","07":"Independence Day","09":"Labor Day","11":"Thanksgiving","12":"Christmas"};
/** Published full-day New York closures with their usual names. */
export const marketHolidays=[...holidays].map(date=>({date,name:date.slice(5,7)==="01"?date.slice(8)==="01"?"New Year’s Day":"Martin Luther King Day":holidayNames[date.slice(5,7)]}));
const early=new Set(['2026-11-27','2026-12-24','2027-11-26','2028-07-03','2028-11-24']);
/** Published days when the regular session ends at 13:00 New York time. */
export const marketEarlyCloses=[...early].sort();
const ny=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function marketSessionOpen(now:Date):boolean{
 if(!Number.isFinite(now.valueOf()))return false;
 const p=Object.fromEntries(ny.formatToParts(now).map(x=>[x.type,x.value]));
 const date=p.year+'-'+p.month+'-'+p.day,minute=Number(p.hour)*60+Number(p.minute);
 return Number(p.year)>=FIRST_YEAR&&Number(p.year)<=LAST_YEAR&&!['Sat','Sun'].includes(p.weekday)&&!holidays.has(date)&&minute>=570&&minute<(early.has(date)?780:960);
}

/** Regular-session closing time in New York, 13:00 on published early-close days. */
export const regularCloseTime=(date:string)=>early.has(date)?"13:00":"16:00";

/** New York session dates, including exchange holidays and weekends. */
export function marketSessionDate(now:Date):string|null{
 if(!Number.isFinite(now.valueOf()))return null;
 const p=Object.fromEntries(ny.formatToParts(now).map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day;
}
export function previousMarketSessionDate(now:Date):string|null{
 const date=marketSessionDate(now);
 if(!date||Number(date.slice(0,4))<FIRST_YEAR||Number(date.slice(0,4))>LAST_YEAR)return null;
 const day=new Date(date+"T00:00:00Z");
 for(let i=0;i<10;i++){
  day.setUTCDate(day.getUTCDate()-1);
  const candidate=day.toISOString().slice(0,10);
  if(day.getUTCFullYear()<FIRST_YEAR)return null;
  if(![0,6].includes(day.getUTCDay())&&!holidays.has(candidate))return candidate;
 }
 return null;
}


/** First session whose 09:30 open is strictly after the instant; null when outside the published calendar. */
export function firstSessionOpeningAfter(instant:Date):string|null{
 let date=marketSessionDate(instant);
 if(!date||Number(date.slice(0,4))<FIRST_YEAR)return null;
 const p=Object.fromEntries(ny.formatToParts(instant).map(x=>[x.type,x.value]));
 if(Number(p.hour)*60+Number(p.minute)>=570)date=addCalendarDays(date,1);
 while(Number(date.slice(0,4))<=LAST_YEAR){if(isTradingDate(date))return date;date=addCalendarDays(date,1);}
 return null;
}

export type MarketSessionState="pre-market"|"regular"|"after-hours"|"overnight"|"closed";
function addCalendarDays(date:string,days:number):string{
 const value=new Date(date+"T12:00:00.000Z");
 value.setUTCDate(value.getUTCDate()+days);
 return value.toISOString().slice(0,10);
}
function isTradingDate(date:string):boolean{
 const year=Number(date.slice(0,4)),day=new Date(date+"T12:00:00.000Z").getUTCDay();
 return year>=FIRST_YEAR&&year<=LAST_YEAR&&day!==0&&day!==6&&!holidays.has(date);
}
/** Distinguishes regular, extended and overnight US equity sessions. */
export function marketSessionState(now:Date):MarketSessionState{
 if(!Number.isFinite(now.valueOf()))return "closed";
 const p=Object.fromEntries(ny.formatToParts(now).map(x=>[x.type,x.value]));
 const date=p.year+"-"+p.month+"-"+p.day,minute=Number(p.hour)*60+Number(p.minute);
 if(marketSessionOpen(now))return "regular";
 if(isTradingDate(date)){
  if(minute>=240&&minute<570)return "pre-market";
  const close=early.has(date)?780:960;
  if(minute>=close&&minute<1200)return "after-hours";
 }
 if(minute>=1200){
  const startDay=new Date(date+"T12:00:00.000Z").getUTCDay();
  const nextDate=addCalendarDays(date,1);
  if(startDay>=0&&startDay<=4&&isTradingDate(nextDate))return "overnight";
 }else if(minute<240){
  const startDate=addCalendarDays(date,-1);
  const startDay=new Date(startDate+"T12:00:00.000Z").getUTCDay();
  if(startDay>=0&&startDay<=4&&isTradingDate(date))return "overnight";
 }
 return "closed";
}
/** Overnight quotes are assigned to the next US trading date. */
export function marketSessionTradingDate(now:Date):string|null{
 const state=marketSessionState(now);
 if(state==="closed")return null;
 const date=marketSessionDate(now);
 if(state!=="overnight"||!date)return date;
 const p=Object.fromEntries(ny.formatToParts(now).map(x=>[x.type,x.value]));
 return Number(p.hour)*60+Number(p.minute)>=1200?addCalendarDays(date,1):date;
}

/** Most recent completed regular session whose SIP daily bar may be read without live entitlement. */
export function lastCompletedSipSession(now:Date):string|null {
 const delayed=new Date(now.valueOf()-15*60_000);
 const date=marketSessionDate(delayed);
 if(!date)return null;
 const parts=Object.fromEntries(ny.formatToParts(delayed).map(part=>[part.type,part.value]));
 const minute=Number(parts.hour)*60+Number(parts.minute);
 return isTradingDate(date)&&minute>=(early.has(date)?780:960)?date:previousMarketSessionDate(delayed);
}

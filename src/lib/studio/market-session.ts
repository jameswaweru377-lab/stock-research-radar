// NYSE published regular-session calendar, 2026–2028. See https://www.nyse.com/trade/hours-calendars
const holidays=new Set(['2026-01-01','2026-01-19','2026-02-16','2026-04-03','2026-05-25','2026-06-19','2026-07-03','2026-09-07','2026-11-26','2026-12-25','2027-01-01','2027-01-18','2027-02-15','2027-03-26','2027-05-31','2027-06-18','2027-07-05','2027-09-06','2027-11-25','2027-12-24','2028-01-17','2028-02-21','2028-04-14','2028-05-29','2028-06-19','2028-07-04','2028-09-04','2028-11-23','2028-12-25']);
const early=new Set(['2026-11-27','2026-12-24','2027-11-26','2028-07-03','2028-11-24']);
const ny=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function marketSessionOpen(now:Date):boolean{
 if(!Number.isFinite(now.valueOf()))return false;
 const p=Object.fromEntries(ny.formatToParts(now).map(x=>[x.type,x.value]));
 const date=p.year+'-'+p.month+'-'+p.day,minute=Number(p.hour)*60+Number(p.minute);
 return Number(p.year)>=2026&&Number(p.year)<=2028&&!['Sat','Sun'].includes(p.weekday)&&!holidays.has(date)&&minute>=570&&minute<(early.has(date)?780:960);
}

/** New York session dates, including exchange holidays and weekends. */
export function marketSessionDate(now:Date):string|null{
 if(!Number.isFinite(now.valueOf()))return null;
 const p=Object.fromEntries(ny.formatToParts(now).map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day;
}

/** UTC timestamp for 09:30 America/New_York on an exchange session date. */
export function marketSessionStartTimestamp(sessionDate:string):string|null{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(sessionDate)||!Number.isFinite(Date.parse(sessionDate+"T00:00:00Z")))return null;
 const noon=new Date(sessionDate+"T12:00:00Z");
 const p=Object.fromEntries(ny.formatToParts(noon).map(x=>[x.type,x.value]));
 const localMinutes=Number(p.hour)*60+Number(p.minute);
 const utcMinutes=12*60;
 const offsetMinutes=localMinutes-utcMinutes;
 return new Date(Date.parse(sessionDate+"T09:30:00Z")-offsetMinutes*60_000).toISOString();
}

export function previousMarketSessionDate(now:Date):string|null{
 const date=marketSessionDate(now);
 if(!date||Number(date.slice(0,4))<2026||Number(date.slice(0,4))>2028)return null;
 const day=new Date(date+"T00:00:00Z");
 for(let i=0;i<10;i++){
  day.setUTCDate(day.getUTCDate()-1);
  const candidate=day.toISOString().slice(0,10);
  if(day.getUTCFullYear()<2026)return null;
  if(![0,6].includes(day.getUTCDay())&&!holidays.has(candidate))return candidate;
 }
 return null;
}

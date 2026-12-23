const ny=new Intl.DateTimeFormat("en-GB",{timeZone:"America/New_York",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
/** The moment a New York clock shows this time on this date, daylight saving included. */
export function easternInstant(date:string,clock:string){
 let t=Date.parse(date+"T"+clock+":00Z");
 // Start with UTC noon-equivalent and resolve Eastern offset (including DST).
 for(let i=0;i<2;i++){const p=Object.fromEntries(ny.formatToParts(new Date(t)).map(x=>[x.type,x.value]));let delta=Number(clock.slice(0,2))*60+Number(clock.slice(3))-Number(p.hour)*60-Number(p.minute);if(delta>720)delta-=1440;if(delta< -720)delta+=1440;t+=delta*60000;}
 return new Date(t).toISOString();
}

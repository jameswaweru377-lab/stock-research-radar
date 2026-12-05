import {marketSessionOpen,marketSessionDate} from "../studio/market-session";
export const MOMENTUM_SLOT_MS=15*60_000;
export function regularSessionBounds(date:string):{start:number;end:number}|null{
  const start=["13:30","14:30"].map(h=>Date.parse(date+"T"+h+":00Z")).find(t=>marketSessionDate(new Date(t))===date&&marketSessionOpen(new Date(t))&&!marketSessionOpen(new Date(t-60000)));
  if(start===undefined)return null;
  return {start,end:start+(marketSessionOpen(new Date(start+210*60000))?390:210)*60000};
}
export function momentumScanSlot(now:Date):string|null{
  if(!marketSessionOpen(now))return null;
  const date=marketSessionDate(now),bounds=date?regularSessionBounds(date):null;
  const slot=Math.floor(now.valueOf()/MOMENTUM_SLOT_MS)*MOMENTUM_SLOT_MS;
  // Hobby Schedules can dispatch within a 15-minute jitter window. Keep the slot anchored to its UTC quarter-hour.
  if(!bounds||slot<bounds.start+MOMENTUM_SLOT_MS||now.valueOf()-slot>=MOMENTUM_SLOT_MS)return null;
  return new Date(slot).toISOString();
}

import { NextResponse } from "next/server";
const STALE_MS=48*3600_000,FUTURE_TOLERANCE_MS=5*60_000;
export async function GET(){
 try {
  const response=await fetch("https://open.er-api.com/v6/latest/USD",{next:{revalidate:300},signal:AbortSignal.timeout(10000)});
  if(!response.ok) throw new Error("FX provider unavailable");
  const data=await response.json();
  const rate=data.rates?.KES;
  if(data.result!=="success"||!Number.isFinite(rate)||rate<=0||!Number.isFinite(data.time_last_update_unix)) throw new Error("Invalid FX data");
  const now=Date.now(),updated=data.time_last_update_unix*1000;
  if(updated>now+FUTURE_TOLERANCE_MS) throw new Error("Future-dated FX data");
  return NextResponse.json({rate,updatedAt:new Date(updated).toISOString(),retrievedAt:new Date(now).toISOString(),stale:now-updated>STALE_MS,source:"ExchangeRate-API",frequency:"daily"});
 } catch {return NextResponse.json({error:"Exchange rate unavailable"},{status:503});}
}

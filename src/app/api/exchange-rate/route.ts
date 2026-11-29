import { NextResponse } from "next/server";
export async function GET(){
 try {
  const response=await fetch("https://open.er-api.com/v6/latest/USD",{next:{revalidate:300},signal:AbortSignal.timeout(10000)});
  if(!response.ok) throw new Error("FX provider unavailable");
  const data=await response.json();
  const rate=data.rates?.KES;
  if(data.result!=="success"||!Number.isFinite(rate)||rate<=0||!Number.isFinite(data.time_last_update_unix)) throw new Error("Invalid FX data");
  return NextResponse.json({rate,updatedAt:new Date(data.time_last_update_unix*1000).toISOString(),source:"ExchangeRate-API",frequency:"daily"});
 } catch {return NextResponse.json({error:"Exchange rate unavailable"},{status:503});}
}

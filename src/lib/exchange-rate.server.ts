/** Daily USD/KES rate from ExchangeRate-API. Throws when the rate is missing, invalid or dated in the future. */
const STALE_MS=48*3600_000,FUTURE_TOLERANCE_MS=5*60_000;
export type UsdKes={rate:number;updatedAt:string;retrievedAt:string;stale:boolean;source:"ExchangeRate-API";frequency:"daily"};
export async function readUsdKes(fetcher:typeof fetch=fetch):Promise<UsdKes>{
 const response=await fetcher("https://open.er-api.com/v6/latest/USD",{next:{revalidate:300},signal:AbortSignal.timeout(10000)} as RequestInit);
 if(!response.ok) throw new Error("FX provider unavailable");
 const data=await response.json();
 const rate=data.rates?.KES;
 if(data.result!=="success"||!Number.isFinite(rate)||rate<=0||!Number.isFinite(data.time_last_update_unix)) throw new Error("Invalid FX data");
 const now=Date.now(),updated=data.time_last_update_unix*1000;
 if(updated>now+FUTURE_TOLERANCE_MS) throw new Error("Future-dated FX data");
 return {rate,updatedAt:new Date(updated).toISOString(),retrievedAt:new Date(now).toISOString(),stale:now-updated>STALE_MS,source:"ExchangeRate-API",frequency:"daily"};
}

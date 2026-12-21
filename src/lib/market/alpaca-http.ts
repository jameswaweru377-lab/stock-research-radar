import {fetchWithoutRedirect} from "../fetch-without-redirect";

// Completed numeric state only: never share a pending fetch across Worker requests.
const cooldowns=new WeakMap<typeof fetch,{key:string;until:number}>();
const fallbackCooldownMs=15_000,maxCooldownMs=120_000;

export class AlpacaRateLimitError extends Error {
 constructor(readonly deferred:boolean){
  super(deferred?"Alpaca market-data request deferred (429).":"Alpaca market-data request failed (429).");
  this.name="AlpacaRateLimitError";
 }
}

/** Alpaca's reset is a Unix timestamp in seconds; Retry-After can also be a date. */
export function alpacaRetryDelay(headers:Headers,now:number):number {
 const retry=headers.get("retry-after")?.trim();
 const retryMs=retry&&/^\d+$/.test(retry)?Number(retry)*1000:retry?Date.parse(retry)-now:NaN;
 const reset=headers.get("x-ratelimit-reset")?.trim();
 const resetMs=reset&&/^\d+$/.test(reset)?Number(reset)*1000-now:NaN;
 const delays=[retryMs,resetMs].filter(n=>Number.isFinite(n)&&n>=0);
 return Math.max(1000,Math.min(maxCooldownMs,delays.length?Math.max(...delays):fallbackCooldownMs));
}

/** Account-scoped, isolate-local cooldown. A different provider or key is unaffected.
 * Do not wait/sleep on a 429, retry it immediately, or forward credentials on redirects.
 */
export async function fetchAlpacaMarketData(url:URL,init:RequestInit,key:string,fetcher:typeof fetch=fetch):Promise<Response>{
 if(url.origin!=="https://data.alpaca.markets")throw new TypeError("Invalid Alpaca market-data origin.");
 let scope=cooldowns.get(fetcher);
 if(!scope||scope.key!==key){scope={key,until:0};cooldowns.set(fetcher,scope);}
 if(scope.until>Date.now())throw new AlpacaRateLimitError(true);
 const response=await fetchWithoutRedirect(url,init,fetcher);
 if(response.status!==429)return response;
 const delay=alpacaRetryDelay(response.headers,Date.now());
 scope.until=Math.max(scope.until,Date.now()+delay);
 // Fixed endpoint category and duration only: no ticker, key, URL or response body.
 const endpoint=url.pathname.endsWith("/snapshots")?"snapshots":url.pathname.endsWith("/bars")?"bars":url.pathname.endsWith("/trades")?"trades":"other";
 console.warn("[alpaca-rate-limit]",endpoint,delay);
 await response.body?.cancel().catch(()=>{});
 throw new AlpacaRateLimitError(false);
}

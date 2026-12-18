import {timingSafeEqual} from "node:crypto";
/** Synthetic token never authorizes RSC prefetch, owner sessions, mutations or private portfolio data. */
function healthTokenMatches(request:Request,secret:string|undefined,accept:string){
 const header=request.headers.get("x-radar-health-token");
 if(request.method!=="GET"||request.headers.has("cookie")||request.headers.has("rsc")||request.headers.has("next-router-state-tree")||request.headers.has("next-router-prefetch")||!request.headers.get("accept")?.includes(accept)||!secret||! /^[A-Za-z0-9_-]{32,200}$/.test(secret)||!header||Buffer.byteLength(header)!==secret.length)return false;
 return timingSafeEqual(Buffer.from(header),Buffer.from(secret));
}
export function healthShellAuthorized(request:Request,secret=process.env.RADAR_HEALTH_TOKEN){
 const url=new URL(request.url);if(!healthTokenMatches(request,secret,"text/html"))return false;
 if(url.pathname==="/market-analysis")return /^\?page=(?:[1-9]|10)$/.test(url.search)||url.search==="?q=NVDA"||url.search==="?mode=after-hours"||url.search==="";
 return url.search===""&&["/","/market-movers","/chart/NVDA","/stocks/NVDA","/chart/crypto/BTC-USD","/portfolio","/crypto-markets","/notifications"].includes(url.pathname);
}

/** Exact fixed-symbol, boolean-only probe; not an authorization for any owner or market-data API. */
export function healthDataAuthorized(request:Request,secret=process.env.RADAR_HEALTH_TOKEN){
 const url=new URL(request.url);
 return url.pathname==="/api/health/market"&&url.search===""&&healthTokenMatches(request,secret,"application/json");
}

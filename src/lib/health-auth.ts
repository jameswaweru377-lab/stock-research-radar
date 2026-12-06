import {timingSafeEqual} from "node:crypto";
/** Synthetic checks can only read the public-data HTML shells below. Never authorizes an API,
 * RSC prefetch, owner session, mutation, arbitrary query or any private portfolio data. */
export function healthShellAuthorized(request:Request,secret=process.env.RADAR_HEALTH_TOKEN){
 const url=new URL(request.url),header=request.headers.get("x-radar-health-token");
 if(request.method!=="GET"||request.headers.has("cookie")||request.headers.has("rsc")||request.headers.has("next-router-state-tree")||request.headers.has("next-router-prefetch")||!request.headers.get("accept")?.includes("text/html")||!secret||! /^[A-Za-z0-9_-]{32,200}$/.test(secret)||!header||Buffer.byteLength(header)!==secret.length)return false;
 if(!timingSafeEqual(Buffer.from(header),Buffer.from(secret)))return false;
 if(url.pathname==="/market-analysis")return /^\?page=(?:[1-9]|10)$/.test(url.search)||url.search==="?q=NVDA"||url.search==="?mode=after-hours"||url.search==="";
 return url.search===""&&["/","/market-movers","/chart/NVDA","/stocks/NVDA","/chart/crypto/BTC-USD","/portfolio","/crypto-markets","/notifications"].includes(url.pathname);
}

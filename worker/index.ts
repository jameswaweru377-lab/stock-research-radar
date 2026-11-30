import {addMomentumNavigation,isMomentumPage,serveMomentumAsset,serveMomentumPage} from "./momentum";
import {dispatchScheduled,workflowStatus,type WorkflowEnv} from "./workflow";
import {serveEdgeFrontend,type FrontendEnv} from "./frontend";
type GatewayEnv=WorkflowEnv & FrontendEnv;
/** Free-tier reverse proxy: Vercel owns all compute, authentication and provider calls.
 * Only explicitly public, immutable Next.js assets may enter the edge cache. */
const appOrigin = "https://stock-research-radar.vercel.app";
const edgeOrigin = "https://stock-research-radar.jameswaweru377.workers.dev";
const writes = new Set(["/api/account","/api/account/push","/api/account/research/evaluate","/api/account/research/luna"]);
const radarCookies = new Set(["__Host-radar-access","__Host-radar-refresh","__Host-radar-pkce","__Secure-radar-account"]);
const requestHeaders = ["accept","accept-language","content-type","sec-fetch-site","sec-fetch-mode","sec-fetch-dest","rsc","next-router-state-tree","next-router-prefetch","next-router-segment-prefetch","next-url","if-none-match","if-modified-since","range","cache-control"];
const noStore = "private, no-store, max-age=0";
type UpstreamFetch = (url: string, init: RequestInit) => Promise<Response>;
type Context = { waitUntil(promise: Promise<unknown>): void };
type EdgeCache = Pick<Cache, "match"|"put">;

function localResponse(method: string, data: object, status = 200) {
  return new Response(method === "HEAD" ? null : JSON.stringify(data), {
    status, headers: {"Content-Type":"application/json; charset=utf-8","Cache-Control":noStore,"Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","X-Radar-Gateway":"cloudflare"}
  });
}
function publicAsset(url: URL) {
  return /^\/_next\/static\/[A-Za-z0-9/_.-]+\.(?:js|css|woff2?|ttf|otf|png|svg|webp|ico)$/.test(url.pathname);
}
function safeCookies(value: string) {
  return value.split(";").map(x => x.trim()).filter(x => radarCookies.has(x.split("=", 1)[0])).join("; ");
}
function rewriteLocation(location: string, path: string, target: URL): string | null {
  try {
    const redirect = new URL(location, target);
    if (redirect.origin === appOrigin && !redirect.username && !redirect.password) {
      return edgeOrigin + redirect.pathname + redirect.search + redirect.hash;
    }
    // This exact login endpoint may redirect to the configured Supabase OAuth
    // provider. Vercel supplies its PKCE parameters; only the callback changes.
    if (path === "/api/auth/google" && redirect.protocol === "https:" &&
        /^[a-z0-9]{20}\.supabase\.co$/.test(redirect.hostname) && !redirect.port &&
        !redirect.username && !redirect.password && redirect.pathname === "/auth/v1/authorize" &&
        redirect.searchParams.get("provider") === "google" &&
        redirect.searchParams.get("redirect_to") === appOrigin + "/api/auth/callback") {
      redirect.searchParams.set("redirect_to", edgeOrigin + "/api/auth/callback");
      return redirect.href;
    }
  } catch { /* Reject malformed and unexpected upstream redirects. */ }
  return null;
}
function responseCookies(headers: Headers) {
  const h = headers as Headers & {getAll?: (name: string) => string[]};
  return typeof h.getSetCookie === "function" ? h.getSetCookie() : h.getAll?.("Set-Cookie") ?? [];
}
function allowedCookie(cookie: string) {
  return radarCookies.has(cookie.split("=",1)[0].trim()) && !/;\s*domain\s*=/i.test(cookie);
}
function cacheable(response: Response) {
  const cc = response.headers.get("Cache-Control") ?? "";
  const vary = response.headers.get("Vary") ?? "";
  return response.status === 200 && /\bpublic\b/i.test(cc) && /\bimmutable\b/i.test(cc) &&
    !/\b(?:private|no-store|no-cache)\b/i.test(cc) && !response.headers.has("Set-Cookie") &&
    (!vary || /^accept-encoding$/i.test(vary.trim())) &&
    /^(?:application\/(?:javascript|x-javascript|font-woff|octet-stream)|text\/(?:javascript|css)|font\/|image\/)/i.test(response.headers.get("Content-Type") ?? "");
}

/** The injected fetch/cache let tests prove which requests reach Vercel. */
export function createGateway(upstream: UpstreamFetch = (url, init) => fetch(url, init), getCache: () => EdgeCache | undefined = () => {
  if (typeof caches === "undefined") return undefined;
  return (caches as CacheStorage & {default?: EdgeCache}).default;
}) {
  return {
    async fetch(request: Request, env?: GatewayEnv, ctx?: Context): Promise<Response> {
      const url = new URL(request.url);
      const method = request.method;
      const json = (data: object, status = 200) => localResponse(method, data, status);
      if (method !== "GET" && method !== "HEAD" && method !== "POST") return json({error:"Method not allowed."},405);
      if (url.pathname === "/healthz" && !url.search && method !== "POST") {
        return json({status:"ok",role:"lightweight-gateway",mode:"reverse-proxy",application:appOrigin,staticCache:"public-immutable-only"});
      }
      if (url.origin !== edgeOrigin) return json({error:"Unrecognized gateway host."},421);
      const momentumAsset = serveMomentumAsset(request, url.pathname);
      if (momentumAsset) return momentumAsset;
      if (method !== "POST" && isMomentumPage(url.pathname)) {
        return serveMomentumPage(request, upstream, appOrigin + "/api/account", safeCookies(request.headers.get("Cookie") ?? ""));
      }
      const frontend = await serveEdgeFrontend(request,env);
      if (frontend) return frontend;
      if (url.pathname === "/workflowz" && !url.search && method !== "POST") return json(workflowStatus(env));
      if (url.pathname === "/api/studio/workflow" || url.pathname.startsWith("/api/studio/workflow/")) return json({error:"Not found."},404);
      if (!/^\/[A-Za-z0-9/_.-]{0,1023}$/.test(url.pathname) || url.pathname.includes("//")) return json({error:"Invalid path."},400);
      if (url.pathname.startsWith("/api/studio/") && /(?:^|\/)[A-Za-z0-9_-]*cron(?:\/|$)/i.test(url.pathname)) return json({error:"Not found."},404);
      // Reject cross-origin writes; Vercel still verifies owner auth and request contents.
      if (method === "POST") {
        if (!writes.has(url.pathname)) return json({error:"Method not allowed."},405);
        const site = request.headers.get("Sec-Fetch-Site");
        if (request.headers.get("Origin") !== edgeOrigin || (site !== null && site !== "same-origin")) return json({error:"Same-origin request required."},403);
      }
      const target = new URL(appOrigin);
      target.pathname = url.pathname;
      target.search = url.search;
      const asset = publicAsset(url);
      const canCache = asset && method === "GET" && !url.search && !request.headers.has("Range") &&
        !request.headers.has("If-None-Match") && !request.headers.has("If-Modified-Since") &&
        !/no-cache|no-store/i.test(request.headers.get("Cache-Control") ?? "");
      const cache = canCache && ctx ? getCache() : undefined;
      const cacheKey = new Request(url.href);
      if (cache) {
        try {
          const hit = await cache.match(cacheKey);
          if (hit && cacheable(hit)) {
            const result = new Response(hit.body, hit);
            result.headers.set("X-Radar-Cache","HIT");
            return result;
          }
        } catch { /* Cache failure must never block research access. */ }
      }
      const headers = new Headers();
      for (const name of requestHeaders) {
        const value = request.headers.get(name);
        if (value !== null) headers.set(name,value);
      }
      if (!asset) {
        const cookies = safeCookies(request.headers.get("Cookie") ?? "");
        if (cookies) headers.set("Cookie",cookies);
        const origin = request.headers.get("Origin");
        if (origin !== null) headers.set("Origin",origin === edgeOrigin ? appOrigin : origin);
      }
      // Only the fixed origin sees request data. No client-supplied routing/auth headers.
      // Cache decisions are explicit below; never allow Cloudflare's fetch cache to store HTML/API.
      const init: RequestInit & {duplex?: "half"} = {
        method, headers, redirect:"manual", cache:"no-store"
      };
      if (method === "POST" && request.body) {init.body = request.body;init.duplex = "half";}
      let upstreamResponse: Response;
      try { upstreamResponse = await upstream(target.href,init); }
      catch { return json({error:"Research backend unavailable. Please retry.",fallback:appOrigin},503); }
      const h = new Headers(upstreamResponse.headers);
      const cookies = responseCookies(upstreamResponse.headers);
      h.delete("Set-Cookie");
      if (!asset) for (const cookie of cookies) if (allowedCookie(cookie)) h.append("Set-Cookie",cookie);
      for (const name of [...h.keys()]) {
        if (name.startsWith("x-middleware-") || name === "connection" || name === "transfer-encoding" ||
            name === "cdn-cache-control" || name === "vercel-cdn-cache-control" || name === "cloudflare-cdn-cache-control") h.delete(name);
      }
      const location = h.get("Location");
      if (location && upstreamResponse.status >= 300 && upstreamResponse.status < 400) {
        const rewritten = rewriteLocation(location,url.pathname,target);
        if (!rewritten) return json({error:"Unexpected backend redirect.",fallback:appOrigin},502);
        h.set("Location",rewritten);
      }
      const immutable = asset && cacheable(upstreamResponse);
      if (!immutable) h.set("Cache-Control",noStore);
      h.set("X-Radar-Gateway","cloudflare");
      h.set("X-Radar-Origin","vercel");
      h.set("X-Radar-Cache",immutable?"MISS":"BYPASS");
      h.set("Referrer-Policy","no-referrer");
      h.set("X-Content-Type-Options","nosniff");
      const response = new Response(method === "HEAD" ? null : upstreamResponse.body,{status:upstreamResponse.status,statusText:upstreamResponse.statusText,headers:h});
      if (cache && ctx && immutable) {
        ctx.waitUntil(cache.put(cacheKey,response.clone()).catch(()=>undefined));
      }
      return asset ? response : addMomentumNavigation(response);
    }
  };
}
const gateway = {
  ...createGateway(),
  scheduled(controller:{scheduledTime:number},env:WorkflowEnv,ctx:Context){
    ctx.waitUntil(dispatchScheduled(controller.scheduledTime,env));
  }
};

export default gateway;

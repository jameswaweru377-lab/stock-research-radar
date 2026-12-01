import { describe, expect, it, vi } from "vitest";
import gateway, { createGateway } from "./index";
const edge = "https://stock-research-radar.jameswaweru377.workers.dev";
const origin = "https://stock-research-radar.vercel.app";
const request = (path: string, init?: RequestInit) => new Request(edge + path, init);
const setup = (response = new Response("origin", {status: 200})) => {
  const upstream = vi.fn(async (_url: string, _init: RequestInit) => response);
  return { upstream, worker: createGateway(upstream) };
};
describe("Cloudflare to Vercel gateway", () => {
  it("answers local health without spending an origin request", async () => {
    const { upstream, worker } = setup();
    expect(await (await worker.fetch(request("/healthz"))).json()).toMatchObject({status: "ok", role: "lightweight-gateway", mode: "reverse-proxy", application: origin});
    expect(upstream).not.toHaveBeenCalled();
  });
  it("streams the actual Vercel response, preserves URL and only sends radar cookies", async () => {
    const { worker, upstream } = setup();
    const response = await worker.fetch(request("/stocks/AAPL?tab=financials", {headers: {Cookie:"__Host-radar-access=fixture; unrelated=private", Authorization:"Bearer fake", "X-Forwarded-Host":"evil.example"}}));
    expect(await response.text()).toBe("origin");
    expect(response.headers.get("X-Radar-Gateway")).toBe("cloudflare");
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    const [url, init] = upstream.mock.calls[0];
    expect(url).toBe(origin + "/stocks/AAPL?tab=financials");
    expect(init.redirect).toBe("manual");
    expect(init.cache).toBe("no-store");
    // Workerd rejects cache:no-store combined with a conflicting Cloudflare cacheTtl.
    expect(init).not.toHaveProperty("cf.cacheTtl");
    const headers = new Headers(init.headers);
    expect(headers.get("Cookie")).toBe("__Host-radar-access=fixture");
    expect(headers.has("Authorization")).toBe(false);
    expect(headers.has("X-Forwarded-Host")).toBe(false);
  });
  it("routes Momentum Radar and its private feed APIs through the live Vercel application", async () => {
    const upstream=vi.fn(async (url:string, _init:RequestInit) => new Response(url.endsWith("/momentum-radar") ? "<main>live Momentum Radar</main>" : "{\"status\":\"ready\"}", {
      headers:{"Content-Type":url.endsWith("/momentum-radar") ? "text/html" : "application/json"}
    }));
    const worker=createGateway(upstream);
    const response=await worker.fetch(request("/momentum-radar",{headers:{Cookie:"__Host-radar-access=fixture"}}));
    expect(await response.text()).toContain("live Momentum Radar");
    expect(upstream).toHaveBeenCalledTimes(1);
    expect(upstream.mock.calls[0][0]).toBe(origin+"/momentum-radar");
    expect(new Headers(upstream.mock.calls[0][1].headers).get("Cookie")).toBe("__Host-radar-access=fixture");
    const feed=await worker.fetch(request("/api/momentum-radar"));
    expect(feed.headers.get("X-Radar-Origin")).toBe("vercel");
    expect(upstream.mock.calls[1][0]).toBe(origin+"/api/momentum-radar");
    const health=await worker.fetch(request("/api/momentum-radar/feed-health"));
    expect(health.headers.get("X-Radar-Origin")).toBe("vercel");
    expect(upstream.mock.calls[2][0]).toBe(origin+"/api/momentum-radar/feed-health");
  });
  it("rewrites a Vercel redirect onto the gateway without following it", async () => {
    const {worker, upstream} = setup(new Response(null, {status:307,headers:{Location:origin+"/login"}}));
    const response = await worker.fetch(request("/"));
    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe(edge+"/login");
    expect(upstream).toHaveBeenCalledTimes(1);
  });
  it("rewrites only the trusted Supabase authorization callback and preserves the PKCE cookie", async () => {
    const auth = new URL("https://dsswwnetoronbornucdd.supabase.co/auth/v1/authorize");
    auth.searchParams.set("provider","google");
    auth.searchParams.set("redirect_to",origin+"/api/auth/callback");
    auth.searchParams.set("code_challenge","fake-challenge");
    const {worker} = setup(new Response(null,{status:307,headers:{Location:auth.href,"Set-Cookie":"__Host-radar-pkce=fixture; Secure; HttpOnly; Path=/; SameSite=Lax"}}));
    const response = await worker.fetch(request("/api/auth/google"));
    const rewritten = new URL(response.headers.get("Location")!);
    expect(rewritten.origin).toBe(auth.origin);
    expect(rewritten.searchParams.get("redirect_to")).toBe(edge+"/api/auth/callback");
    expect(rewritten.searchParams.get("code_challenge")).toBe("fake-challenge");
    expect(response.headers.get("Set-Cookie")).toContain("__Host-radar-pkce=fixture");
  });
  it("passes the callback to Vercel and preserves multiple host-only cookies", async () => {
    const h = new Headers({Location:origin+"/"});
    h.append("Set-Cookie","__Host-radar-access=fixture; Path=/; Secure; HttpOnly");
    h.append("Set-Cookie","__Host-radar-refresh=fixture; Path=/; Secure; HttpOnly");
    const {worker, upstream} = setup(new Response(null,{status:307,headers:h}));
    const response = await worker.fetch(request("/api/auth/callback?code=fixture",{headers:{Cookie:"__Host-radar-pkce=fixture"}}));
    expect(upstream.mock.calls[0][0]).toBe(origin+"/api/auth/callback?code=fixture");
    expect(response.headers.getSetCookie()).toHaveLength(2);
    expect(response.headers.get("Location")).toBe(edge+"/");
  });
  it("blocks unexpected redirect destinations instead of sending credentials", async () => {
    const {worker,upstream} = setup(new Response(null,{status:302,headers:{Location:"https://evil.example/"}}));
    expect((await worker.fetch(request("/api/account"))).status).toBe(502);
    expect(upstream).toHaveBeenCalledTimes(1);
  });
  it("requires a same-origin write and forwards valid account requests", async () => {
    const {worker, upstream} = setup();
    for (const headers of ([{Origin:"https://evil.example"}, {}, {Origin:edge,"Sec-Fetch-Site":"cross-site"}] as Record<string,string>[])) {
      expect((await worker.fetch(request("/api/account",{method:"POST",headers,body:"{}"}))).status).toBe(403);
    }
    expect(upstream).not.toHaveBeenCalled();
    const response = await worker.fetch(request("/api/account",{method:"POST",headers:{Origin:edge,"Sec-Fetch-Site":"same-origin","Content-Type":"application/json"},body:"{}"}));
    expect(response.status).toBe(200);
    expect(new Headers(upstream.mock.calls[0][1].headers).get("Origin")).toBe(origin);
    expect(upstream.mock.calls[0][1].body).toBeInstanceOf(ReadableStream);
  });
  it("blocks cron, non-allowlisted writes, alternate hosts and encoded slash paths", async () => {
    const {worker,upstream}=setup();
    for (const path of ["/api/studio/cron","/api/studio/luna-cron","/api/studio/issuer-screen-cron"]) expect((await worker.fetch(request(path))).status).toBe(404);
    expect((await worker.fetch(request("/api/health",{method:"POST",headers:{Origin:edge}}))).status).toBe(405);
    expect((await worker.fetch(request("/%2f%2fevil.example"))).status).toBe(400);
    expect((await worker.fetch(new Request("https://evil.example/"))).status).toBe(421);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("does not retain private credentials or cache a private response on a static path", async () => {
    const {worker,upstream}=setup(new Response("private",{headers:{"Cache-Control":"private, no-store","Set-Cookie":"__Host-radar-access=fixture"}}));
    const response=await worker.fetch(request("/_next/static/chunks/example.js",{headers:{Cookie:"__Host-radar-access=fixture"}}));
    expect(new Headers(upstream.mock.calls[0][1].headers).has("Cookie")).toBe(false);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
  });
  it("stores and serves only immutable public assets without a second upstream request", async () => {
    const stored = new Map<string, Response>();
    const cache = {
      async match(key: RequestInfo | URL) { return stored.get(String((key as Request).url))?.clone(); },
      async put(key: RequestInfo | URL, value: Response) { stored.set(String((key as Request).url),value); }
    };
    const upstream = vi.fn(async () => new Response("const publicAsset=1", {headers:{"Cache-Control":"public, max-age=31536000, immutable","Content-Type":"application/javascript"}}));
    const worker = createGateway(upstream,()=>cache);
    const jobs: Promise<unknown>[] = [];
    const context = {waitUntil: (job:Promise<unknown>)=>{jobs.push(job);}};
    const first = await worker.fetch(request("/_next/static/chunks/hashed.js"),undefined,context);
    expect(first.headers.get("X-Radar-Cache")).toBe("MISS");
    await Promise.all(jobs);
    const second = await worker.fetch(request("/_next/static/chunks/hashed.js"),undefined,context);
    expect(second.headers.get("X-Radar-Cache")).toBe("HIT");
    expect(await second.text()).toBe("const publicAsset=1");
    expect(upstream).toHaveBeenCalledTimes(1);
  });
  it("never caches dynamic content even if Vercel describes it as public", async () => {
    const put=vi.fn(async()=>undefined);
    const cache={match:vi.fn(async()=>undefined),put};
    const upstream=vi.fn(async()=>new Response("private", {headers:{"Cache-Control":"public, max-age=31536000, immutable","Content-Type":"text/html"}}));
    const worker=createGateway(upstream,()=>cache);
    const response=await worker.fetch(request("/"),undefined,{waitUntil:()=>{}});
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(put).not.toHaveBeenCalled();
  });
  it("returns a safe fallback when Vercel is unreachable", async () => {
    const worker=createGateway(async()=>{throw new Error("internal information")});
    const result=await worker.fetch(request("/"));
    expect(result.status).toBe(503);
    expect(await result.text()).not.toContain("internal information");
  });
  it("exports the runtime entry point",()=>expect(typeof gateway.fetch).toBe("function"));
});

it("serves a safe local workflow policy without forwarding the internal processor endpoint",async()=>{
 const upstream=vi.fn();
 const worker=createGateway(upstream);
 const token="a".repeat(64);
 const response=await worker.fetch(request("/workflowz"),{RADAR_WORKFLOW_ENABLED:"true",RADAR_STUDIO_REPORT_TOKEN:token});
 expect(await response.json()).toMatchObject({version:1,configured:true,policy:{issuerBatch:25,lunaTop:15},issuerSchedule:"regular US market session / 30 minutes"});
 expect((await worker.fetch(request("/api/studio/workflow"))).status).toBe(404);
 expect(upstream).not.toHaveBeenCalled();
});

describe("progressive edge login", () => {
  const enabled = {RADAR_EDGE_LOGIN_ENABLED:"true"};
  it("serves the public login and its own assets without any Vercel requests", async () => {
    const {worker,upstream}=setup();
    const login=await worker.fetch(request("/login?error=denied"),enabled);
    expect(login.status).toBe(200);
    expect(login.headers.get("X-Radar-Origin")).toBe("cloudflare");
    expect(login.headers.get("Cache-Control")).toContain("no-store");
    expect(login.headers.get("Content-Security-Policy")).toContain("form-action 'self'");
    const html=await login.text();
    expect(html).toContain('name="radar-frontend" content="edge-login"');
    expect(html).toContain('href="/api/auth/google"');
    expect(html).toContain('method="post" action="/api/account"');
    expect(html).not.toContain("error=denied");
    for(const [path,type] of [["/edge-ui/login.v1.css","text/css"],["/edge-ui/login.v1.js","text/javascript"]]){
      const asset=await worker.fetch(request(path),enabled);
      expect(asset.headers.get("Content-Type")).toContain(type);
      expect((await asset.text()).length).toBeGreaterThan(100);
    }
    const head=await worker.fetch(request("/login",{method:"HEAD"}),enabled);
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
    expect(upstream).not.toHaveBeenCalled();
  });
  it("keeps RSC navigation, private pages and the authentication API on Vercel", async () => {
    for(const [path,init] of [
      ["/login?_rsc=fixture",{}],
      ["/login",{headers:{RSC:"1"}}],
      ["/login",{headers:{"Next-Router-Prefetch":"1"}}],
      ["/",{headers:{Cookie:"__Host-radar-access=fixture"}}],
      ["/api/auth/google",{}],
      ["/api/account",{method:"POST",headers:{Origin:edge,"Content-Type":"application/json"},body:"{}"}]
    ] as [string,RequestInit][]){
      const {worker,upstream}=setup();
      expect((await worker.fetch(request(path,init),enabled)).headers.get("X-Radar-Origin")).toBe("vercel");
      expect(upstream).toHaveBeenCalledTimes(1);
    }
    const {worker,upstream}=setup();
    expect((await worker.fetch(request("/login"),{RADAR_EDGE_LOGIN_ENABLED:"false"})).headers.get("X-Radar-Origin")).toBe("vercel");
    expect(upstream).toHaveBeenCalledTimes(1);
  });
  it("does not allow writes to local frontend assets or unauthorized hosts", async () => {
    const {worker,upstream}=setup();
    expect((await worker.fetch(request("/edge-ui/login.v1.js",{method:"POST",headers:{Origin:edge}}),enabled)).status).toBe(405);
    expect((await worker.fetch(new Request("https://evil.example/login"),enabled)).status).toBe(421);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("serves only allowlisted, correctly typed public assets and strips credentials", async () => {
    const {worker,upstream}=setup();
    const fetchAsset=vi.fn(async(_request:Request)=>new Response("font",{headers:{"Content-Type":"font/woff2"}}));
    const result=await worker.fetch(request("/fonts/InterVariable.woff2",{headers:{Cookie:"__Host-radar-access=fixture",Authorization:"Bearer fixture"}}),{...enabled,ASSETS:{fetch:fetchAsset}});
    expect(result.headers.get("X-Radar-Origin")).toBe("cloudflare");
    expect(fetchAsset.mock.calls[0][0].headers.has("Cookie")).toBe(false);
    expect(fetchAsset.mock.calls[0][0].headers.has("Authorization")).toBe(false);
    expect(upstream).not.toHaveBeenCalled();
    const bad=vi.fn(async(_request:Request)=>new Response("<html>wrong asset</html>",{headers:{"Content-Type":"text/html"}}));
    expect((await worker.fetch(request("/radar-192.png"),{...enabled,ASSETS:{fetch:bad}})).headers.get("X-Radar-Origin")).toBe("vercel");
    expect(upstream).toHaveBeenCalledTimes(1);
  });
});

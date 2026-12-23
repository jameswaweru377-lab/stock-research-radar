import {healthShellAuthorized,healthDataAuthorized} from "./lib/health-auth";
import { NextRequest, NextResponse } from "next/server";
import { accessCookie, refreshCookie, privateEnabled, ownerFor, validRefresh, authRequest, validSession, setSession, clearSessionCookies, noCache } from "./lib/private-session";
const cronPaths = new Set(["/api/studio/cron","/api/studio/discovery-cron","/api/studio/push-cron","/api/studio/issuer-screen-cron","/api/studio/luna-cron","/api/studio/momentum-cron","/api/studio/workflow"]);
// Worker cron calls that carry the report token. The private gate lets them reach the route, which checks the token itself and refuses on a mismatch.
const bearerJobs:Record<string,{method:string;query?:string}>={"/api/studio":{method:"GET",query:"refresh"},"/api/market/forward-test":{method:"POST"},"/api/market/forward-movers":{method:"POST"}};
export function bearerJob(request:Pick<NextRequest,"method"|"headers"|"nextUrl">){
  const job=bearerJobs[request.nextUrl.pathname];
  return Boolean(job&&request.method===job.method&&(!job.query||request.nextUrl.searchParams.get(job.query)==="1")&&/^Bearer [a-f0-9]{64}$/.test(request.headers.get("authorization")??""));
}
/** The Android app signs in with a bearer token. It is checked once here, then forwarded as an ordinary same-origin
 * signed-in request so the routes need no second path. It never falls back to a cookie and never sets one. */
async function appRequest(request:NextRequest,token:string){
  if(!await ownerFor(token))return NextResponse.json({error:"Sign in to continue."},{status:401});
  const headers=new Headers(request.headers);
  headers.set("cookie",accessCookie+"="+token);
  headers.set("origin",request.nextUrl.origin);
  headers.delete("sec-fetch-site");
  headers.delete("authorization");
  return NextResponse.next({request:{headers}});
}
export async function proxy(request: NextRequest) {
  const path=request.nextUrl.pathname;
  if (!privateEnabled()) {
    // Fail closed: a production deployment that lost its private-site flag must not serve the site to everyone.
    if (process.env.NODE_ENV === "production" && process.env.RADAR_DEMO_MODE !== "true" && !cronPaths.has(path)) return noCache(NextResponse.json({ error: "Private site configuration unavailable." }, { status: 503 }));
    return NextResponse.next();
  }
  if (path === "/login" || path === "/api/auth/google" || path === "/api/auth/callback" || cronPaths.has(path)) return NextResponse.next();
  if (bearerJob(request)) return noCache(NextResponse.next());
  if(healthShellAuthorized(request)||healthDataAuthorized(request))return noCache(NextResponse.next());
  const api=path.startsWith("/api/");
  const accountApi=path==="/api/account";
  const denied=()=>noCache(clearSessionCookies(api?NextResponse.json({error:"Sign in to continue."},{status:401}):NextResponse.redirect(new URL("/login",request.url))));
  const bearer=api?/^bearer(?:\s+(.*))?$/i.exec(request.headers.get("authorization")??""):null;
  try {
    if (bearer) return noCache(await appRequest(request,bearer[1]??""));
    const access=request.cookies.get(accessCookie)?.value;
    if (await ownerFor(access)) return noCache(NextResponse.next());
    const refresh=request.cookies.get(refreshCookie)?.value;
    if (validRefresh(refresh)) {
      const r=await authRequest("token?grant_type=refresh_token",{refresh_token:refresh});
      if (r.ok) {
        const session=await r.json();
        if (validSession(session) && await ownerFor(session.access_token)) {
          request.cookies.set(accessCookie,session.access_token);
          request.cookies.set(refreshCookie,session.refresh_token);
          return noCache(setSession(NextResponse.next({request:{headers:request.headers}}),session));
        }
      } else if (r.status >= 500 || r.status === 429) throw new Error("Auth unavailable");
    }
    // The account API implements its own owner verification and permits password fallback.
    return accountApi?noCache(NextResponse.next()):denied();
  } catch {
    return noCache(NextResponse.json({error:"Authentication temporarily unavailable. Please retry."},{status:503}));
  }
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|radar-192.png|radar-512.png|fonts/).*)"] };


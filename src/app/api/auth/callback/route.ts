import { NextRequest, NextResponse } from "next/server";
import { allowedOrigin, authRequest, cookieOptions, pkceCookie, ownerFor, validSession, setSession, noCache } from "@/lib/private-session";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const url=new URL(request.url);
  const end=(path:string)=>{const r=noCache(NextResponse.redirect(new URL(path,url)));r.cookies.set(pkceCookie,"",cookieOptions(0));return r;};
  if (!allowedOrigin(url)) return end("/login?error=unavailable&stage=origin");
  const code=url.searchParams.get("code"), verifier=request.cookies.get(pkceCookie)?.value;
  if (!code || code.length>1024 || !verifier || !/^[A-Za-z0-9_-]{64}$/.test(verifier)) return end("/login?error=cancelled");
  let stage="exchange";
  try {
    const r=await authRequest("token?grant_type=pkce",{auth_code:code,code_verifier:verifier});
    if (!r.ok) return end("/login?error=cancelled");
    stage="parse-session";
    const session=await r.json();
    stage="verify-owner";
    if (!validSession(session) || !await ownerFor(session.access_token)) return end("/login?error=denied");
    stage="set-session";
    return setSession(end("/"),session);
  } catch { return end("/login?error=unavailable&stage="+stage); }
}

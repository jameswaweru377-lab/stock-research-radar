import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { authConfig, allowedOrigin, pkceCookie, cookieOptions, noCache } from "@/lib/private-session";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const origin = new URL(request.url);
  const cfg=authConfig();
  if (!cfg || !allowedOrigin(origin)) return noCache(NextResponse.redirect(new URL("/login?error=unavailable",origin)));
  const verifier=randomBytes(48).toString("base64url");
  const challenge=createHash("sha256").update(verifier).digest("base64url");
  const url=new URL(cfg.base+"/auth/v1/authorize");
  url.search=new URLSearchParams({provider:"google",redirect_to:origin.origin+"/api/auth/callback",code_challenge:challenge,code_challenge_method:"s256",scopes:"openid email profile",prompt:"select_account"}).toString();
  const response=noCache(NextResponse.redirect(url));
  response.cookies.set(pkceCookie,verifier,cookieOptions(600));
  return response;
}

import { NextRequest, NextResponse } from "next/server";
import { allowedOrigin, authRequest, cookieOptions, pkceCookie, ownerFor, validSession, setSession, noCache } from "@/lib/private-session";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const end = (path: string) => {
    const response = noCache(NextResponse.redirect(new URL(path, url)));
    response.cookies.set(pkceCookie, "", cookieOptions(0));
    return response;
  };

  if (!allowedOrigin(url)) {
    console.error("[auth-callback] rejected origin", { hostname: url.hostname, protocol: url.protocol });
    return end("/login?error=origin_rejected");
  }

  const code = url.searchParams.get("code");
  const verifier = request.cookies.get(pkceCookie)?.value;
  if (!code || code.length > 1024 || !verifier || !/^[A-Za-z0-9_-]{64}$/.test(verifier)) {
    console.error("[auth-callback] PKCE callback data missing", {
      hasCode: Boolean(code),
      codeLength: code?.length ?? 0,
      hasVerifier: Boolean(verifier),
      verifierLength: verifier?.length ?? 0,
    });
    return end("/login?error=pkce_missing");
  }

  let stage: "token_exchange" | "owner_verification" = "token_exchange";
  try {
    const tokenResponse = await authRequest("token?grant_type=pkce", { auth_code: code, code_verifier: verifier });
    if (!tokenResponse.ok) {
      console.error("[auth-callback] token exchange rejected", { status: tokenResponse.status });
      return end("/login?error=token_exchange_rejected");
    }

    const session = await tokenResponse.json();
    if (!validSession(session)) {
      console.error("[auth-callback] token exchange returned invalid session shape");
      return end("/login?error=invalid_session");
    }

    stage = "owner_verification";
    const owner = await ownerFor(session.access_token);
    if (!owner) {
      console.error("[auth-callback] authenticated user failed owner verification");
      return end("/login?error=owner_denied");
    }

    return setSession(end("/"), session);
  } catch (error) {
    console.error("[auth-callback] failed", {
      stage,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return end(stage === "owner_verification" ? "/login?error=owner_check_unavailable" : "/login?error=token_exchange_unavailable");
  }
}

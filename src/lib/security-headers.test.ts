import {expect,it} from "vitest";
import {securityHeaders} from "./security-headers";
it("sets browser hardening headers and stages CSP without enforcing a policy on OAuth or charts",()=>{
 const headers=new Headers(securityHeaders.map(({key,value})=>[key,value]));
 expect(headers.get("x-content-type-options")).toBe("nosniff");
 expect(headers.get("x-frame-options")).toBe("DENY");
 expect(headers.get("strict-transport-security")).toBe("max-age=31536000");
 expect(headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
 expect(headers.get("permissions-policy")).toContain("camera=()");
 expect(headers.has("content-security-policy")).toBe(false);
 const csp=headers.get("content-security-policy-report-only");
 for(const source of ["frame-ancestors 'none'","https://accounts.google.com","https://*.supabase.co","wss://radar-market-stream.jameswaweru377.workers.dev","https://cdn.brandfetch.io"])expect(csp).toContain(source);
});

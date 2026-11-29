import { describe, expect, it } from "vitest";
import { allowedOrigin, validAccess, validRefresh, validSession, isOwner } from "./private-session";
describe("private site authentication",()=>{
 it("rejects malformed provider tokens",()=>{expect(validAccess("bad")).toBe(false);expect(validRefresh("abc;evil")).toBe(false);expect(validSession({access_token:"a.b.c",refresh_token:"0123456789",expires_in:0})).toBe(false);});
 it("rejects untrusted redirect origins",()=>{expect(allowedOrigin(new URL("https://stock-research-radar.vercel.app.evil.test"))).toBe(false);expect(allowedOrigin(new URL("https://stock-research-radar.vercel.app"))).toBe(true);});
 it("allows the exact Cloudflare deployment and rejects unrelated origins",()=>{expect(allowedOrigin(new URL("https://stock-research-radar.jameswaweru377.workers.dev"))).toBe(true);expect(allowedOrigin(new URL("https://stock-research-radar.jameswaweru377.workers.dev.evil.test"))).toBe(false);expect(allowedOrigin(new URL("https://stock-research-radar.jameswaweru377.workers.dev:8443"))).toBe(false);});
 it("requires the configured immutable owner UUID",()=>{const old=process.env.RADAR_INVESTMENT_OWNER_ID;try{delete process.env.RADAR_INVESTMENT_OWNER_ID;expect(isOwner("any")).toBe(false);process.env.RADAR_INVESTMENT_OWNER_ID="owner";expect(isOwner("owner")).toBe(true);expect(isOwner("other")).toBe(false);}finally{if(old===undefined)delete process.env.RADAR_INVESTMENT_OWNER_ID;else process.env.RADAR_INVESTMENT_OWNER_ID=old;}});
});

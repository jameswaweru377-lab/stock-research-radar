import { createECDH, createPublicKey, verify } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { pushConfiguration, validatePushEndpoint, signVapid, encryptEndpoint, decryptEndpoint, createPushHandlers, sendDailyReportPush, sendAlertPush } from "./web-push-server";
const key=createECDH("prime256v1");key.generateKeys();
const pk=key.getPublicKey().toString("base64url"),priv=Buffer.from(key.getPrivateKey().toString("hex").padStart(64,"0"),"hex").toString("base64url");
const owner="11111111-1111-4111-8111-111111111111";
const env={NODE_ENV:"production",RADAR_PUSH_ENABLED:"true",RADAR_CLOUD_SYNC_ENABLED:"true",RADAR_STUDIO_REPORT_ENABLED:"true",SUPABASE_URL:"https://abcdefghijklmnopqrst.supabase.co",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_"+"x".repeat(30),RADAR_RESEARCH_OWNER_ID:owner,RADAR_PUSH_TOKEN:"a".repeat(64),RADAR_PUSH_ENCRYPTION_KEY:Buffer.alloc(32,2).toString("base64url"),RADAR_PUSH_VAPID_PUBLIC_KEY:pk,RADAR_PUSH_VAPID_PRIVATE_KEY:priv,RADAR_PUSH_VAPID_SUBJECT:"mailto:research@example.test"};
const endpoint="https://fcm.googleapis.com/fcm/send/abc:opaque_token";
const verified={id:owner,is_anonymous:false,role:"authenticated",email:"owner@example.test",email_confirmed_at:"2026-11-27T10:00:00Z",factors:[]};
const timestamp=new Date("2026-11-28T09:00:00Z");
const request=(method:string,body?:object,origin="https://radar.example",cookie=true)=>new Request("https://radar.example/api/account/push",{method,headers:{Origin:origin,"Sec-Fetch-Site":"same-origin","Content-Type":"application/json",...(cookie?{Cookie:"__Secure-radar-account=aaa.bbb.ccc"}:{})},...(body?{body:JSON.stringify(body)}:{})});

describe("restricted Web Push transport",()=>{
  it("fails closed without independent keys, a verified owner configuration, or a matching P-256 key pair",()=>{
    expect(pushConfiguration(env)).not.toBeNull();
    expect(pushConfiguration({...env,RADAR_PUSH_ENABLED:"false"})).toBeNull();
    expect(pushConfiguration({...env,RADAR_PUSH_VAPID_PRIVATE_KEY:Buffer.alloc(32,3).toString("base64url")})).toBeNull();
    expect(pushConfiguration({...env,RADAR_RESEARCH_OWNER_ID:""})).toBeNull();
    expect(pushConfiguration({...env,CRON_SECRET:env.RADAR_PUSH_TOKEN})).toBeNull();
  });
  it("accepts only tightly scoped known HTTPS push resources; rejects SSRF and URL tricks",()=>{
    for(const approved of [endpoint,"https://updates.push.services.mozilla.com/wpush/v2/opaque-123","https://web.push.apple.com/opaque_123"])expect(validatePushEndpoint(approved)).toBe(approved);
    for(const denied of ["http://fcm.googleapis.com/fcm/send/abc","https://localhost/path","https://fcm.googleapis.com.evil.test/fcm/send/abc","https://fcm.googleapis.com@evil.test/fcm/send/abc","https://fcm.googleapis.com:444/fcm/send/abc","https://fcm.googleapis.com/fcm/send/abc?forward=x","https://fcm.googleapis.com/fcm/send/../abc","https://fcm.googleapis.com/fcm/send/%2fabc","https://fcm.googleapis.com/internal/path","https://web.push.apple.com.evil.test/abc","https://web.push.apple.com/abc#evil"])expect(validatePushEndpoint(denied)).toBeNull();
  });
  it("produces a valid RFC8292 ES256 JOSE signature and binds encrypted endpoint to owner and digest",()=>{
    const cfg=pushConfiguration(env)!;
    const header=signVapid(endpoint,cfg,timestamp);
    const token=header.match(/^vapid t=([^,]+), k=([^,]+)$/)!;
    expect(token[2]).toBe(pk);
    const [a,b,s]=token[1].split(".");
    expect(JSON.parse(Buffer.from(a,"base64url").toString())).toMatchObject({alg:"ES256"});
    expect(JSON.parse(Buffer.from(b,"base64url").toString())).toEqual({aud:"https://fcm.googleapis.com",exp:Math.floor(timestamp.getTime()/1000)+3600,sub:env.RADAR_PUSH_VAPID_SUBJECT});
    const point=Buffer.from(pk,"base64url");const pub=createPublicKey({key:{kty:"EC",crv:"P-256",x:point.subarray(1,33).toString("base64url"),y:point.subarray(33,65).toString("base64url")},format:"jwk"});
    expect(verify("sha256",Buffer.from(a+"."+b),{key:pub,dsaEncoding:"ieee-p1363"},Buffer.from(s,"base64url"))).toBe(true);
    const encrypted=encryptEndpoint(endpoint,cfg);expect(encrypted.ciphertext).not.toContain("fcm");expect(decryptEndpoint(encrypted.digest,encrypted.ciphertext,cfg)).toBe(endpoint);
    expect(decryptEndpoint("b".repeat(64),encrypted.ciphertext,cfg)).toBeNull();
    expect(decryptEndpoint(encrypted.digest,encrypted.ciphertext.slice(0,-1)+"!",cfg)).toBeNull();
  });
});

describe("owner push registration and daily delivery",()=>{
  it("rejects unauthenticated, cross-origin, non-owner, MFA, and arbitrary payload attempts before storage",async()=>{
    const fetcher=vi.fn(async()=>new Response(JSON.stringify({...verified,id:"22222222-2222-4222-8222-222222222222"})));
    const handlers=createPushHandlers({env,fetcher:fetcher as typeof fetch});
    expect((await handlers.POST(request("POST",{action:"subscribe",endpoint},"https://evil.test"))).status).toBe(403);
    expect((await handlers.POST(request("POST",{action:"subscribe",endpoint},undefined,false))).status).toBe(401);
    expect(fetcher).not.toHaveBeenCalled();
    expect((await handlers.POST(request("POST",{action:"subscribe",endpoint}))).status).toBe(403);
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify({...verified,factors:[{status:"verified"}]})));
    expect((await handlers.POST(request("POST",{action:"subscribe",endpoint}))).status).toBe(403);
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify(verified)));
    expect((await handlers.POST(request("POST",{action:"subscribe",endpoint,message:"buy this"}))).status).toBe(400);
    expect(fetcher.mock.calls.length).toBe(3);
  });
  it("readiness exposes only the public key and verified count; missing Origin or unsupported endpoint cannot mutate storage",async()=>{
    const fetcher=vi.fn(async (url:string|URL|Request)=>String(url).includes("/auth/")?new Response(JSON.stringify(verified)):new Response(JSON.stringify({status:"ready",count:2})));
    const handlers=createPushHandlers({env,fetcher:fetcher as typeof fetch});
    const ready=await handlers.GET(request("GET"));expect(ready.status).toBe(200);expect(await ready.json()).toEqual({status:"ready",count:2,publicKey:pk});
    const noOrigin=new Request("https://radar.example/api/account/push",{method:"POST",headers:{Cookie:"__Secure-radar-account=aaa.bbb.ccc","Content-Type":"application/json"},body:JSON.stringify({action:"revoke-all"})});
    expect((await handlers.POST(noOrigin)).status).toBe(403);
    expect((await handlers.POST(request("POST",{action:"subscribe",endpoint:"https://evil.test/private"}))).status).toBe(400);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
  it("stores only encrypted endpoint metadata for explicit subscribe, and supports revoke",async()=>{
    const fetcher=vi.fn(async (url:string|URL|Request, init?:RequestInit)=>String(url).includes("/auth/")?new Response(JSON.stringify(verified)):new Response(JSON.stringify(init?.body&&JSON.parse(String(init.body)).p_action==="subscribe"?{status:"registered",expiresAt:"2026-12-28T09:00:00Z"}:{status:"revoked"})));
    const handlers=createPushHandlers({env,fetcher:fetcher as typeof fetch});
    const joined=await handlers.POST(request("POST",{action:"subscribe",endpoint}));expect(joined.status).toBe(200);expect(await joined.json()).toMatchObject({status:"registered"});
    const stored=JSON.parse(String(fetcher.mock.calls[1][1]?.body));expect(stored.p_owner).toBe(owner);expect(stored.p_ciphertext).not.toContain(endpoint);expect(stored.p_endpoint_digest).toMatch(/^[a-f0-9]{64}$/);
    expect((await handlers.POST(request("POST",{action:"unsubscribe",endpoint}))).status).toBe(200);
    expect((await handlers.POST(request("POST",{action:"revoke-all"}))).status).toBe(200);
  });
  it("claims a session before one bounded empty push attempt, never exposes recipient data, and removes expired endpoints",async()=>{
    const cfg=pushConfiguration(env)!;const data=encryptEndpoint(endpoint,cfg);
    const fetcher=vi.fn(async(url:string|URL|Request,init?:RequestInit)=>{
      const u=String(url);
      if(u.includes("/rpc/radar_studio_push_claim"))return new Response(JSON.stringify([{digest:data.digest,ciphertext:data.ciphertext,consentedAt:"2026-11-27T09:00:00Z"}]));
      if(u===endpoint){expect(init?.method).toBe("POST");expect(init?.redirect).toBe("manual");expect((init?.body as Uint8Array).byteLength).toBe(0);expect(new Headers(init?.headers).get("Authorization")).toMatch(/^vapid t=/);return new Response(null,{status:410});}
      return new Response(JSON.stringify("revoked"));
    });
    expect(await sendDailyReportPush("2026-11-27",{env,fetcher:fetcher as typeof fetch,clock:()=>timestamp})).toEqual({status:"attempted",attempted:1,accepted:0,expired:1});
    expect(fetcher).toHaveBeenCalledTimes(3);expect(String(fetcher.mock.calls[0][0])).toContain("claim");expect(String(fetcher.mock.calls[2][0])).toContain("expire");
  });
  it("does not send if disabled, session stale, store malformed or empty",async()=>{
    const fetcher=vi.fn(async()=>new Response(JSON.stringify([])));
    expect((await sendDailyReportPush("2026-11-27",{env:{...env,RADAR_PUSH_ENABLED:"false"},fetcher:fetcher as typeof fetch,clock:()=>timestamp})).status).toBe("disabled");
    expect((await sendDailyReportPush("2026-11-26",{env,fetcher:fetcher as typeof fetch,clock:()=>timestamp})).attempted).toBe(0);
    expect(fetcher).not.toHaveBeenCalled();
    expect((await sendDailyReportPush("2026-11-27",{env,fetcher:fetcher as typeof fetch,clock:()=>timestamp})).attempted).toBe(0);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("refuses a malformed or tampered claimed target before any provider request",async()=>{
    const cfg=pushConfiguration(env)!;const sealed=encryptEndpoint(endpoint,cfg);
    const fetcher=vi.fn(async()=>new Response(JSON.stringify([{digest:"f".repeat(64),ciphertext:sealed.ciphertext,consentedAt:"2026-11-27T00:00:00Z"}])));
    expect(await sendDailyReportPush("2026-11-27",{env,fetcher:fetcher as typeof fetch,clock:()=>timestamp})).toEqual({status:"unavailable",attempted:0,accepted:0,expired:0});
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

});

it("requires renewed consent keys, uses modern owner cookie, sends encrypted payload and expires 410",async()=>{
 const modern={...env,RADAR_PRIVATE_SITE_ENABLED:"true",RADAR_INVESTMENT_OWNER_ID:owner};
 const client=createECDH("prime256v1");client.generateKeys();const publicKey=client.getPublicKey().toString("base64url"),auth=Buffer.alloc(16,7).toString("base64url");
 let saved:Record<string,string>|undefined;
 const fetcher=vi.fn<typeof fetch>(async(input,init)=>{
  const url=String(input);if(url.includes("/auth/"))return Response.json(verified);
  if(url===endpoint){expect(new Headers(init?.headers).get("Content-Encoding")).toBe("aes128gcm");expect(Buffer.from(init?.body as Uint8Array).includes(Buffer.from("Synthetic"))).toBe(false);return new Response(null,{status:410})}
  const p=JSON.parse(String(init?.body));
  if(p.p_action==="renew"){saved=p;return Response.json({status:"registered",expiresAt:"2026-12-28T09:00:00Z"})}
  if(p.p_action==="targets")return Response.json(saved?[{digest:saved.p_digest,ciphertext:saved.p_ciphertext,keys:saved.p_keys,consentedAt:"2026-11-27T09:00:00Z"}]:[]);
  return Response.json("revoked");
 });
 const deps={env:modern,fetcher};const row={title:"Synthetic",body:"Test",url:"/stocks/NVDA",created_at:timestamp.toISOString()};
 expect(await sendAlertPush(row,deps)).toBe("Not set up");
 const handlers=createPushHandlers(deps);
 const req=new Request("https://radar.example/api/account/push",{method:"POST",headers:{Origin:"https://radar.example",Cookie:"__Host-radar-access=aaa.bbb.ccc","Content-Type":"application/json"},body:JSON.stringify({action:"subscribe-alerts",endpoint,p256dh:publicKey,auth})});
 expect((await handlers.POST(req)).status).toBe(200);
 expect(saved?.p_keys).not.toContain(auth);expect(saved?.p_keys).not.toContain(publicKey);
 expect(await sendAlertPush(row,deps)).toBe("Failed");
 expect(fetcher.mock.calls.some(c=>String(c[0]).includes("radar_studio_push_expire"))).toBe(true);
});

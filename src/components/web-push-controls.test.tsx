import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { WebPushControlsView, initialPushState } from "./web-push-controls";
const callbacks={onCheck:()=>{},onEnable:()=>{},onDisable:()=>{},onRevokeAll:()=>{},onCancel:()=>{},onPreview:()=>{}};
describe("owner opt-in background push controls",()=>{
 it("cannot request a device subscription until both owner and browser readiness pass",()=>{
    const html=renderToStaticMarkup(<WebPushControlsView state={{...initialPushState,owner:"disabled",browser:"ready"}} busy={false} message="" confirmAll={false} preview={false} {...callbacks}/>);
    expect(html).toContain("Background daily digest");expect(html).toMatch(/disabled=""[^>]*>Enable this device/);expect(html).toContain("Delivery has not been independently verified");
 });
 it("does not claim delivery from readiness; offers explicit enable and revoke",()=>{
    const html=renderToStaticMarkup(<WebPushControlsView state={{...initialPushState,owner:"ready",browser:"ready",publicKey:"public",secure:true,permission:"granted",count:1,local:true,keyMatches:true,registered:false}} busy={false} message="" confirmAll={false} preview={false} {...callbacks}/>);
    expect(html).toContain("Enable this device");expect(html).toContain("Disable this device");expect(html).toContain("Revoke all devices");expect(html).toContain("generic daily report");
    expect(html).not.toContain("Notification delivered successfully");
 });
 it("never marks a denied or expired device consent as ready",()=>{
  for(const state of [
   {...initialPushState,owner:"ready" as const,browser:"denied" as const,permission:"denied" as const,publicKey:"public",secure:true,local:true,keyMatches:true,registered:true,expiresAt:"2099-01-01T00:00:00Z"},
   {...initialPushState,owner:"ready" as const,browser:"ready" as const,permission:"granted" as const,publicKey:"public",secure:true,local:true,keyMatches:true,registered:true,expiresAt:"2020-01-01T00:00:00Z"},
  ]){
   const html=renderToStaticMarkup(<WebPushControlsView state={state} busy={false} message="" confirmAll={false} preview={false} {...callbacks}/>);
   expect(html).not.toContain("Consent active on this device");
   expect(html).toContain("Not verified");
  }
 });
 it("shows active consent only when owner, browser, secure context, permission and expiry agree",()=>{
  const state={...initialPushState,owner:"ready" as const,browser:"ready" as const,permission:"granted" as const,secure:true,publicKey:"public",local:true,keyMatches:true,registered:true,expiresAt:"2099-01-01T00:00:00Z"};
  const html=renderToStaticMarkup(<WebPushControlsView state={state} busy={false} message="" confirmAll={false} preview={false} {...callbacks}/>);
  expect(html).toContain("Consent active on this device");expect(html).toContain("Delivery has not been independently verified");
  const insecure=renderToStaticMarkup(<WebPushControlsView state={{...state,secure:false}} busy={false} message="" confirmAll={false} preview={false} {...callbacks}/>);
  expect(insecure).not.toContain("Consent active on this device");expect(insecure).toMatch(/disabled=""[^>]*>Renew 30-day consent/);
 });
 it("shows an in-page preview without representing a report or delivery as real",()=>{
  const html=renderToStaticMarkup(<WebPushControlsView state={{...initialPushState,owner:"disabled",browser:"unsupported"}} busy={false} message="" confirmAll={false} preview={true} {...callbacks}/>);
  expect(html).toContain("Local preview only");expect(html).toContain("Daily research report available");
  expect(html).toContain("No report was generated and no notification was sent");
  expect(html).toContain("Preview notification in page");
  expect(html).toMatch(/disabled=""[^>]*>Enable this device/);
 });
});

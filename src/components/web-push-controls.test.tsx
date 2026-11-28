import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { WebPushControlsView, initialPushState } from "./web-push-controls";
const callbacks={onCheck:()=>{},onEnable:()=>{},onDisable:()=>{},onRevokeAll:()=>{},onCancel:()=>{}};
describe("owner opt-in background push controls",()=>{
 it("cannot request a device subscription until both owner and browser readiness pass",()=>{
    const html=renderToStaticMarkup(<WebPushControlsView state={{...initialPushState,owner:"disabled",browser:"ready"}} busy={false} message="" confirmAll={false} {...callbacks}/>);
    expect(html).toContain("Background daily digest");expect(html).toMatch(/disabled=""[^>]*>Enable this device/);expect(html).toContain("Delivery has not been independently verified");
 });
 it("does not claim delivery from readiness; offers explicit enable and revoke",()=>{
    const html=renderToStaticMarkup(<WebPushControlsView state={{...initialPushState,owner:"ready",browser:"ready",publicKey:"public",count:1,local:true,keyMatches:true,registered:false}} busy={false} message="" confirmAll={false} {...callbacks}/>);
    expect(html).toContain("Enable this device");expect(html).toContain("Disable this device");expect(html).toContain("Revoke all devices");expect(html).toContain("generic daily report");
    expect(html).not.toContain("Notification delivered successfully");
 });
});

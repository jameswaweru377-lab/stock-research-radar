import { afterEach, describe, expect, it, vi } from "vitest";
import { notifyStudioReportReady } from "../../components/pwa-controls";

afterEach(() => vi.unstubAllGlobals());
function browser(permission: NotificationPermission, consent: boolean, visibility: DocumentVisibilityState) {
  const storage = new Map<string, string>([["radar.foreground-notifications.v1", consent ? "yes" : "no"]]);
  const notify = vi.fn(async () => undefined);
  vi.stubGlobal("Notification", { permission });
  vi.stubGlobal("window", { isSecureContext: true, Notification: globalThis.Notification });
  vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) });
  vi.stubGlobal("document", { visibilityState: visibility });
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration: vi.fn(async () => ({ active: {}, showNotification: notify })) } });
  return { notify, storage };
}

describe("daily report foreground notification", () => {
  it.each([["denied", true, "visible"], ["granted", false, "visible"], ["granted", true, "hidden"]] as const)("does not alert without permission, app consent and visibility", async (permission, consent, visibility) => {
    const { notify } = browser(permission, consent, visibility);
    expect(await notifyStudioReportReady("2026-11-27")).toBe(false);
    expect(notify).not.toHaveBeenCalled();
  });
  it("notifies at most once per newer session in this browser and stores a date only", async () => {
    const { notify, storage } = browser("granted", true, "visible");
    expect(await notifyStudioReportReady("2026-11-27")).toBe(true);
    expect(await notifyStudioReportReady("2026-11-27")).toBe(false);
    expect(await notifyStudioReportReady("2026-11-26")).toBe(false);
    expect(await notifyStudioReportReady("2026-11-30")).toBe(true);
    expect(notify).toHaveBeenCalledTimes(2);
    expect(storage.get("radar.daily-report-notified.v1")).toBe("2026-11-30");
    expect(notify).toHaveBeenLastCalledWith("Research report ready", expect.objectContaining({ body: "Open Reports to review data coverage and source timestamps." }));
  });
});

import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

function loadWorker(response: Response | Error = new Error("Offline")) {
  const handlers = new Map<string, (event: Record<string, unknown>) => void>();
  const fetcher = vi.fn(async () => { if (response instanceof Error) throw response; return response; });
  runInNewContext(readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8"), {
    self: { location: { origin: "https://radar.example" }, addEventListener: (type: string, listener: (event: Record<string, unknown>) => void) => handlers.set(type, listener) },
    fetch: fetcher, URL, Response,
  });
  return {
    fetcher,
    request(method: string, url: string, mode: string) {
      const respondWith = vi.fn();
      handlers.get("fetch")?.({ request: { method, url, mode }, respondWith });
      return respondWith.mock.calls[0]?.[0] as Promise<Response> | undefined;
    },
  };
}

describe("service worker's data-safe offline policy", () => {
  it("leaves API, cross-origin, mutation and non-navigation requests untouched", () => {
    const worker = loadWorker();
    expect(worker.request("GET", "https://radar.example/api/sec/EXEL", "navigate")).toBeUndefined();
    expect(worker.request("GET", "https://other.example/", "navigate")).toBeUndefined();
    expect(worker.request("POST", "https://radar.example/reports", "navigate")).toBeUndefined();
    expect(worker.request("GET", "https://radar.example/reports", "cors")).toBeUndefined();
    expect(worker.fetcher).not.toHaveBeenCalled();
  });
  it("fetches document navigation without storing or using a cached data response", async () => {
    const live = new Response("fresh document");
    const worker = loadWorker(live);
    expect(await worker.request("GET", "https://radar.example/reports", "navigate")).toBe(live);
    expect(worker.fetcher).toHaveBeenCalledWith(expect.objectContaining({ mode: "navigate" }), { cache: "no-store" });
  });
  it("returns a static no-store offline message without exposing research data", async () => {
    const worker = loadWorker();
    const fallback = await worker.request("GET", "https://radar.example/watchlist", "navigate");
    expect(fallback?.status).toBe(503);
    expect(fallback?.headers.get("Cache-Control")).toBe("no-store");
    expect(await fallback?.text()).toContain("No cached research data");
  });
});

describe("foreground notification privacy and consent", () => {
  async function setupNotification(permission: NotificationPermission, consent: string | null, visibilityState: DocumentVisibilityState) {
    const send = vi.fn();
    const getRegistration = vi.fn(async () => ({ active: {}, showNotification: send }));
    const { notifyReportReady } = await import("../components/pwa-controls");
    vi.stubGlobal("Notification", { permission });
    vi.stubGlobal("window", { isSecureContext: true, Notification: globalThis.Notification });
    vi.stubGlobal("localStorage", { getItem: () => consent });
    vi.stubGlobal("document", { visibilityState });
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration } });
    return { send, getRegistration, notifyReportReady };
  }

  it.each([
    ["denied", "yes", "visible"],
    ["default", "yes", "visible"],
    ["granted", null, "visible"],
    ["granted", "no", "visible"],
    ["granted", "yes", "hidden"],
  ] as const)("does not notify for %s permission / %s consent / %s visibility", async (permission, consent, visibility) => {
    try {
      const { send, getRegistration, notifyReportReady } = await setupNotification(permission, consent, visibility);
      expect(await notifyReportReady()).toBe(false);
      expect(getRegistration).not.toHaveBeenCalled();
      expect(send).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("requests only a generic foreground report-ready notification after permission and opt-in", async () => {
    try {
      const { send, notifyReportReady } = await setupNotification("granted", "yes", "visible");
      expect(await notifyReportReady()).toBe(true);
      expect(send).toHaveBeenCalledOnce();
      expect(send).toHaveBeenCalledWith("Research report ready", expect.objectContaining({
        body: "Open Reports to review data coverage and source timestamps.",
      }));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

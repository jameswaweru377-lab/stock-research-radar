"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import styles from "./pwa-controls.module.css";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
type WorkerState = "checking" | "ready" | "unavailable";
type BrowserState = { worker: WorkerState; install: "available" | "installed" | "manual"; notification: "unsupported" | NotificationPermission; optedIn: boolean };

const preferenceKey = "radar.foreground-notifications.v1";
const browserEvent = "radar:pwa-preferences";
const defaultState: BrowserState = { worker: "checking", install: "manual", notification: "unsupported", optedIn: false };
const serverSnapshot = JSON.stringify(defaultState);
let workerState: WorkerState = "checking";
let deferredInstall: InstallPromptEvent | null = null;
let installedThisSession = false;
let sessionOptIn: boolean | null = null;

function signalChange() {
  window.dispatchEvent(new Event(browserEvent));
}

function readOptIn() {
  if (sessionOptIn !== null) return sessionOptIn;
  try { return localStorage.getItem(preferenceKey) === "yes"; } catch { return false; }
}

function saveOptIn(enabled: boolean) {
  try {
    localStorage.setItem(preferenceKey, enabled ? "yes" : "no");
    sessionOptIn = null;
    signalChange();
    return true;
  } catch {
    sessionOptIn = enabled;
    signalChange();
    return false;
  }
}

function getBrowserSnapshot() {
  const installed = installedThisSession || window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const notification = window.isSecureContext && "Notification" in window ? Notification.permission : "unsupported";
  const state: BrowserState = {
    worker: workerState, install: installed ? "installed" : deferredInstall ? "available" : "manual",
    notification, optedIn: notification === "granted" && readOptIn(),
  };
  return JSON.stringify(state);
}

function subscribe(onChange: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === preferenceKey || event.key === null) {
      sessionOptIn = null;
      onChange();
    }
  }
  const mode = window.matchMedia("(display-mode: standalone)");
  window.addEventListener(browserEvent, onChange);
  window.addEventListener("storage", onStorage);
  window.addEventListener("focus", onChange);
  mode.addEventListener("change", onChange);
  return () => {
    window.removeEventListener(browserEvent, onChange);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("focus", onChange);
    mode.removeEventListener("change", onChange);
  };
}

/** Mounted once in the root layout. It registers the worker and retains a browser-provided install prompt. */
export function PwaRegistration() {
  useEffect(() => {
    const onInstallPrompt = (event: Event) => {
      event.preventDefault();
      deferredInstall = event as InstallPromptEvent;
      signalChange();
    };
    const onInstalled = () => {
      installedThisSession = true;
      deferredInstall = null;
      signalChange();
    };
    window.addEventListener("beforeinstallprompt", onInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);
    if (window.isSecureContext && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).then(() => {
        workerState = "ready";
        signalChange();
      }).catch(() => {
        workerState = "unavailable";
        signalChange();
      });
    } else {
      workerState = "unavailable";
      signalChange();
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", onInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  return null;
}

function eligibleForForegroundNotification() {
  return window.isSecureContext && "Notification" in window && Notification.permission === "granted" &&
    readOptIn() && document.visibilityState === "visible";
}

/** A generic local notification only, with app consent, browser permission and a visible workspace. */
export async function notifyReportReady(): Promise<boolean> {
  if (!eligibleForForegroundNotification()) return false;
  const options: NotificationOptions = {
    body: "Open Reports to review data coverage and source timestamps.",
    icon: "/radar-192.png",
    tag: "radar-research-report",
  };
  try {
    const registration = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration("/") : undefined;
    if (!eligibleForForegroundNotification()) return false;
    if (registration?.active) await registration.showNotification("Research report ready", options);
    else new Notification("Research report ready", options);
    return true;
  } catch {
    return false;
  }
}

const studioNotificationKey = "radar.daily-report-notified.v1";
let notifyingSession: string | null = null;
/** Once per newer US market session, in an open and visible tab. No background polling or push. */
export async function notifyStudioReportReady(session: string): Promise<boolean> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(session) || !eligibleForForegroundNotification() || notifyingSession !== null) return false;
  try {
    const previous = localStorage.getItem(studioNotificationKey);
    if (previous !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(previous) || previous >= session)) return false;
  } catch { return false; }
  notifyingSession = session;
  try {
    if (!(await notifyReportReady())) return false;
    localStorage.setItem(studioNotificationKey, session);
    return true;
  } catch { return false; } finally { notifyingSession = null; }
}

export function PwaControls() {
  const state: BrowserState = JSON.parse(useSyncExternalStore(subscribe, getBrowserSnapshot, () => serverSnapshot));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function install() {
    const prompt = deferredInstall;
    if (!prompt || busy) return;
    setBusy(true);
    try {
      await prompt.prompt();
      const { outcome } = await prompt.userChoice;
      if (outcome === "accepted") {
        setMessage("Install request accepted. Your browser will complete installation if supported.");
      } else {
        setMessage("Installation was dismissed.");
      }
    } catch {
      setMessage("Use the browser menu to install this workspace if available.");
    } finally {
      if (deferredInstall === prompt) deferredInstall = null;
      signalChange();
      setBusy(false);
    }
  }

  async function enableNotifications() {
    if (busy || !window.isSecureContext || !("Notification" in window)) return;
    setBusy(true);
    try {
      const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (permission !== "granted") {
        saveOptIn(false);
        setMessage("Browser notification permission was not granted.");
      } else {
        const persisted = saveOptIn(true);
        setMessage(persisted ? "Foreground report notifications enabled." : "Notifications enabled for this tab only because preferences could not be saved.");
      }
    } catch {
      setMessage("Unable to enable browser notifications here.");
    } finally {
      signalChange();
      setBusy(false);
    }
  }

  return (
    <section className={styles.card + " panel"} aria-labelledby="pwa-options-heading">
      <div className={styles.heading}>
        <div><p className="eyebrow">Optional browser features</p><h2 id="pwa-options-heading">Use Radar on your device</h2></div>
        <span className="badge">On device</span>
      </div>
      <div className={styles.options}>
        <div className={styles.option}>
          <div className={styles.icon} aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><rect x="5" y="2.5" width="14" height="19" rx="2.5"/><path d="M12 6v8m-3-3 3 3 3-3M10 18h4"/></svg></div>
          <div>
            <h3>Install workspace</h3>
            <p className="muted">{state.install === "installed" ? "Opened as an installed app." : state.worker === "unavailable" ? "Installation support is unavailable here. Use a supported browser over HTTPS or localhost." : "Pin Radar from your browser menu or use Add to Home Screen where supported. Internet is required for research data."}</p>
          </div>
          {state.install === "available" && <button className="action" disabled={busy} type="button" onClick={install}>Install</button>}
        </div>
        <div className={styles.option}>
          <div className={styles.icon} aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M18 8a6 6 0 0 0-12 0c0 6-2 6-2 9h16c0-3-2-3-2-9M10 21h4"/></svg></div>
          <div>
            <h3>Foreground report notifications</h3>
            <p className="muted">{state.notification === "denied" ? "Permission is blocked. Change notification permission in your browser settings to enable it." : state.notification === "unsupported" ? "Browser notifications are unavailable on this device." : state.optedIn ? "Enabled for viewed daily research and manually generated reports while a workspace tab is visible." : "Off. Enable to receive a notification for viewed daily research and manually generated reports while this tab is visible."}</p>
            <p className={styles.detail}>This switch is foreground-only. Background daily-digest delivery requires separate owner/device consent. No financial signals or trade notifications.</p>
          </div>
          {state.optedIn ? <button className="control" disabled={busy} type="button" onClick={() => { const persisted = saveOptIn(false); setMessage(persisted ? "Foreground notifications disabled." : "Foreground notifications disabled for this tab; browser storage is unavailable."); }}>Disable</button>
            : <button className="control" type="button" onClick={enableNotifications} disabled={busy || state.notification === "unsupported" || state.notification === "denied"}>Enable</button>}
        </div>
      </div>
      {message && <p className={styles.message} role="status">{message}</p>}
    </section>
  );
}

/* No Cache API or data snapshots. This worker supplies only an honest static offline fallback. */
const offlineDocument = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Radar is offline</title>
<style>
:root{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f3f1e8;color:#26392e;font:1rem/1.6 system-ui,sans-serif}
main{max-width:30rem;margin:1rem;border-radius:1.2rem;padding:2rem;background:#fffcf6;border:1px solid #dddcd1}h1{line-height:1.1;margin-top:0}a{display:inline-block;margin-top:.6rem;border-radius:2rem;background:#294b3b;color:white;text-decoration:none;padding:.65rem 1.05rem}a:focus-visible{outline:3px solid #ac853c;outline-offset:3px}
@media(prefers-color-scheme:dark){body{background:#17211b;color:#f3f3e8}main{background:#222e26;border-color:#425146}a{background:#bbd8bd;color:#182d1e}}
</style></head><body><main><p>Stock Research Radar</p><h1>You're offline</h1><p>No cached research data is shown. Reconnect to retrieve current evidence and dated observations.</p><a href="/">Try the workspace again</a></main></body></html>`;

self.addEventListener("install", event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || request.mode !== "navigate" || url.origin !== self.location.origin ||
      url.pathname === "/api" || url.pathname.startsWith("/api/")) return;
  event.respondWith(fetch(request, { cache: "no-store" }).catch(() => new Response(offlineDocument, {
    status: 503,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  })));
});

/* Empty payload remains the existing daily digest; encrypted alert payload is schema validated. */
self.addEventListener("push", event => {
  event.waitUntil((async () => {
    // Do not show a previously queued message after this browser subscription has been revoked.
    if (!self.registration.pushManager || !await self.registration.pushManager.getSubscription()) return;
    if(event.data){
      let data;try{data=event.data.json()}catch{return}
      if(!data||typeof data.title!=="string"||data.title.length>120||typeof data.body!=="string"||data.body.length>500||typeof data.url!=="string"||!/^\/(notifications|market-analysis|stocks\/[A-Z][A-Z0-9.-]{0,9})$/.test(data.url))return;
      await self.registration.showNotification(data.title,{body:data.body,icon:"/radar-192.png",data:{url:data.url}});
      return;
    }
    await self.registration.showNotification("Daily research report available", {
      body: "Open Stock Research Radar to review the latest archived US market session.",
      icon: "/radar-192.png", tag: "radar-daily-digest", renotify: false,
    });
  })());
});

/* Both foreground and opted-in background notifications open a fixed same-origin report route. */
self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const path=event.notification.data?.url;
    const url = new URL(typeof path==="string"&&/^\/(notifications|market-analysis|stocks\/[A-Z][A-Z0-9.-]{0,9})$/.test(path)?path:"/reports", self.location.origin).href;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find(client => client.url === url);
    if (existing) await existing.focus();
    else await self.clients.openWindow(url);
  })());
});

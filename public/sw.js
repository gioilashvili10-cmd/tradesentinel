// Minimal service worker for Realm.
// It makes the site installable as an app. It deliberately does NOT cache pages
// or API calls: the app is server-rendered with login and live data, so stale
// cached copies could show the wrong account or outdated numbers.
// The only thing it adds is a friendly message when the network is down.

const OFFLINE_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Realm — Offline</title>
<style>
  html,body{height:100%;margin:0;background:#000;color:#e8fff1;font-family:system-ui,sans-serif}
  body{display:flex;align-items:center;justify-content:center;text-align:center;padding:24px}
  h1{font-size:20px;margin:0 0 8px}
  p{margin:0 0 20px;color:#8aa699;font-size:14px}
  button{background:#00ff88;color:#04140c;border:0;border-radius:8px;padding:10px 18px;font-weight:600;cursor:pointer}
</style></head>
<body><div>
  <h1>You're offline</h1>
  <p>Realm needs an internet connection. Check it and try again.</p>
  <button onclick="location.reload()">Try again</button>
</div><script>addEventListener("online",function(){location.reload()})</script></body></html>`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  // one quiet second try first: a connection that blinks for a moment should not put the offline screen up
  event.respondWith(
    fetch(event.request.clone())
      .catch(() => new Promise((done) => setTimeout(done, 1200)).then(() => fetch(event.request)))
      .catch(() => new Response(OFFLINE_HTML, { headers: { "Content-Type": "text/html; charset=utf-8" } })),
  );
});

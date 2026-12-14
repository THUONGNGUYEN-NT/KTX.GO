const CACHE_NAME = "ktxgo-pwa-v10";
const STATIC_ASSETS = ["/", "/manifest.json", "/icons/icon-192.svg", "/icons/icon-512.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Stale-while-revalidate cho static assets để tối ưu tốc độ tải trên mạng 4G yếu tại sảnh KTX
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  const isStaticAsset =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/manifest.json";

  if (isStaticAsset) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        const networkFetch = fetch(event.request).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return res;
        });
        return cached || networkFetch;
      })
    );
    return;
  }

  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let data = {};
  try {
    data = event.data.json();
  } catch {
    data = { body: event.data.text() };
  }

  const basePath = self.location.pathname.startsWith("/KTX.GO") ? "/KTX.GO" : "";
  const isCall = data.type === "call";
  const targetUrl = data.url || "/";
  const resolvedUrl = targetUrl.startsWith("http")
    ? targetUrl
    : `${basePath}${targetUrl.startsWith("/") ? targetUrl : `/${targetUrl}`}`;

  event.waitUntil(
    self.registration.showNotification(data.title || "KTXGo", {
      body: data.body || "Bạn có tin nhắn mới trên KTXGo",
      icon: `${basePath}/icons/icon-192.svg`,
      badge: `${basePath}/icons/icon-192.svg`,
      tag: data.tag || "ktxgo-chat",
      requireInteraction: isCall,
      vibrate: isCall ? [300, 150, 300, 150, 300] : [150, 80, 150],
      data: { url: resolvedUrl },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "/";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.includes(targetUrl) && "focus" in client) {
          return client.focus();
        }
      }
      return clients.openWindow(targetUrl);
    })
  );
});

const CACHE_NAME = "chain-shell-v24";
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./fonts/figtree-latin.woff2",
  "./fonts/figtree-latin-ext.woff2",
  "./app.js",
  "./db.js",
  "./firebase-config.js",
  "./firebase-auth.js",
  "./vendor/firebase-auth.js",
  "./firebase-sync.js",
  "./firestore-store.js",
  "./manifest.webmanifest",
  "./icon.svg",
  "./apple-touch-icon.png",
  "./icon-192.png",
  "./icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.match(event.request).then((cached) => cached ?? fetch(event.request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
      }
      return response;
    })),
  );
});

self.addEventListener("sync", (event) => {
  if (event.tag !== "chain-firebase-sync") return;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) client.postMessage({ type: "CHAIN_SYNC_PENDING" });
    }),
  );
});

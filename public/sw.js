// Service Worker v4 — Offline-First App Shell & Immutable Asset Caching
const CACHE_VERSION = "math-center-v4.0";
const APP_SHELL_CACHE = `${CACHE_VERSION}-shell`;
const ASSET_CACHE = `${CACHE_VERSION}-assets`;
const APP_SHELL_URLS = [
  "/",
  "/index.html",
  "/manifest.json",
];

// Install: Pre-cache critical app shell & manifest
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(APP_SHELL_CACHE)
      .then((cache) =>
        cache.addAll(APP_SHELL_URLS).catch((err) => {
          console.warn("[SW v4] Pre-cache partial warning:", err);
        })
      )
      .then(() => self.skipWaiting())
  );
});

// Activate: Clean up older cache versions
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names.map((name) => {
            if (name !== APP_SHELL_CACHE && name !== ASSET_CACHE) {
              return caches.delete(name);
            }
            return undefined;
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

function shouldBypassCache(url) {
  return (
    url.includes("/api/") ||
    url.includes("supabase.co") ||
    url.includes("firestore.googleapis.com") ||
    url.includes("firebaseapp.com") ||
    url.includes("identitytoolkit.googleapis.com") ||
    url.includes("chrome-extension")
  );
}

function isHashedStaticAsset(request) {
  const url = request.url;
  return (
    url.includes("/assets/") ||
    url.endsWith(".js") ||
    url.endsWith(".css") ||
    url.endsWith(".woff2") ||
    url.endsWith(".woff") ||
    url.endsWith(".svg") ||
    url.endsWith(".png") ||
    url.endsWith(".ico")
  );
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || shouldBypassCache(request.url)) {
    return;
  }

  // 1. HTML Navigation: Network-First with cached app-shell fallback so offline opens cleanly
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(APP_SHELL_CACHE).then((cache) => {
              cache.put(request, copy).catch(() => {});
              cache.put("/index.html", response.clone()).catch(() => {});
            });
          }
          return response;
        })
        .catch(() =>
          caches
            .match(request)
            .then((cached) => cached || caches.match("/index.html") || caches.match("/"))
            .then(
              (fallback) =>
                fallback ||
                new Response("Offline — app shell not cached yet", {
                  status: 503,
                  statusText: "Offline",
                })
            )
        )
    );
    return;
  }

  // 2. Hashed JS/CSS/Fonts/Icons: Cache-First (instant offline startup after first visit)
  if (isHashedStaticAsset(request)) {
    event.respondWith(
      caches.open(ASSET_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request)
            .then((response) => {
              if (response && (response.status === 200 || response.type === "opaque")) {
                cache.put(request, response.clone()).catch(() => {});
              }
              return response;
            })
            .catch(
              () =>
                new Response("Offline asset unavailable", {
                  status: 503,
                  statusText: "Offline",
                })
            );
        })
      )
    );
    return;
  }

  // 3. Default GET requests: Network-First with cache fallback
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(ASSET_CACHE).then((cache) => {
            cache.put(request, copy).catch(() => {});
          });
        }
        return response;
      })
      .catch(() =>
        caches.match(request).then(
          (cached) =>
            cached ||
            new Response("Offline resource unavailable", {
              status: 503,
              statusText: "Offline",
            })
        )
      )
  );
});

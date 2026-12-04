const CACHE_NAME = "mototrack-shell-v3";
const OFFLINE_PAGE = "/offline.html";
const APP_SHELL = "/";
const REQUIRED_SHELL_FILES = [
  "/manifest.json",
  "/icon-192.png",
  "/icon-512.png",
  OFFLINE_PAGE,
];

function isAppStaticAsset(pathname) {
  return (
    pathname.startsWith("/_expo/") ||
    pathname.startsWith("/assets/") ||
    pathname === "/manifest.json" ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/icon-192.png" ||
    pathname === "/icon-512.png" ||
    pathname === "/apple-touch-icon.png" ||
    pathname === "/favicon.ico" ||
    pathname === "/favicon.svg"
  );
}

function getShellAssetUrls(html) {
  const urls = new Set();
  const attributes = /(?:src|href)=["']([^"']+)["']/g;
  for (const match of html.matchAll(attributes)) {
    try {
      const url = new URL(match[1], self.location.origin);
      if (
        url.origin === self.location.origin &&
        isAppStaticAsset(url.pathname)
      ) {
        urls.add(`${url.pathname}${url.search}`);
      }
    } catch {
      // Ignore non-URL HTML attributes.
    }
  }
  return [...urls];
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(REQUIRED_SHELL_FILES);

      const response = await fetch(APP_SHELL, { cache: "reload" });
      if (!response.ok) {
        throw new Error(`MotoTrack app shell returned HTTP ${response.status}`);
      }
      await cache.put(APP_SHELL, response.clone());
      await cache.put("/index.html", response.clone());

      const html = await response.text();
      await Promise.all(
        getShellAssetUrls(html).map(async (url) => {
          try {
            const asset = await fetch(url, { cache: "reload" });
            if (asset.ok) await cache.put(url, asset);
          } catch {
            // The shell remains usable online if an optional asset fails.
          }
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => (key.startsWith("mototrack-offline-") || key.startsWith("mototrack-shell-")) && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    // Only the public app shell is cached. API responses and rider data never are.
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (
            response.ok &&
            (url.pathname === "/" || url.pathname === "/index.html") &&
            response.headers.get("content-type")?.includes("text/html")
          ) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(APP_SHELL, response.clone());
            await cache.put("/index.html", response.clone());
          }
          return response;
        } catch {
          const cache = await caches.open(CACHE_NAME);
          return (
            (await cache.match(APP_SHELL)) ||
            (await cache.match("/index.html")) ||
            (await cache.match(OFFLINE_PAGE)) ||
            Response.error()
          );
        }
      })(),
    );
    return;
  }

  if (!isAppStaticAsset(url.pathname)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;

      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    })(),
  );
});

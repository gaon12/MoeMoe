/// <reference lib="webworker" />

/**
 * MoeMoe offline shell.
 *
 * Bump this when the caching strategy changes. Every cache whose name does not
 * match is deleted on activation, so a bump is also how stale entries are
 * evicted.
 */
const CACHE_NAME = "moemoe-shell-v3";

/** The document to fall back to when a navigation cannot reach the network. */
const APP_SHELL_URL = "/index.html";

const PRECACHED_URLS = [APP_SHELL_URL, "/manifest.webmanifest", "/favicon.png"];

/**
 * Same-origin paths that must always come from the network:
 * - `/api/` is the time and CORS-proxy backend. A stale clock is worse than
 *   no clock, and proxied wallpapers are large and single-use.
 * - `/version.json` is how the app learns a new build is deployed. Serving it
 *   from cache would hide every update behind the copy it replaced.
 * - `/.env` is a deployment record, not something the app reads.
 */
function isNetworkOnlyPath(pathname) {
  return (
    pathname.startsWith("/api/") ||
    pathname === "/version.json" ||
    pathname === "/.env"
  );
}

/**
 * Cross-origin responses are wallpapers, weather and geolocation. They are
 * opaque, individually up to 20 MB, and never requested twice, so only
 * same-origin GETs are ever cached.
 */
function isCacheable(request, url) {
  return (
    request.method === "GET" &&
    url.origin === self.location.origin &&
    !isNetworkOnlyPath(url.pathname)
  );
}

/**
 * Only an HTML document may become the offline shell. Opening
 * `/api/time.php` or a proxied image directly in a tab is also a navigation,
 * and storing that response under `/index.html` would replace the app with a
 * JSON blob or a picture the next time the device is offline.
 */
function isAppShellResponse(response, url) {
  const contentType = response.headers.get("Content-Type") ?? "";
  return (
    response.ok &&
    response.type === "basic" &&
    !response.redirected &&
    url.origin === self.location.origin &&
    !isNetworkOnlyPath(url.pathname) &&
    contentType.toLowerCase().startsWith("text/html")
  );
}

/** Content-hashed build output: the URL changes whenever the bytes do. */
function isImmutableAsset(url) {
  return url.pathname.startsWith("/assets/");
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) {
    return cached;
  }

  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
  }
  return response;
}

/**
 * Navigations go to the network first so a deployed build is picked up as soon
 * as the user is online, and fall back to the cached shell when they are not.
 */
async function networkFirstForNavigation(request, url) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (isAppShellResponse(response, url)) {
      await cache.put(APP_SHELL_URL, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await cache.match(APP_SHELL_URL);
    if (cached) {
      return cached;
    }
    throw error;
  }
}

/** Serve the stored copy immediately and refresh it in the background. */
async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);

  const network = fetch(request)
    .then(async (response) => {
      if (response.ok) {
        await cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => cached);

  return cached ?? network;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHED_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name !== CACHE_NAME)
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.mode === "navigate") {
    // Navigations to the backend (opening an API URL directly) are left to
    // the browser entirely, so neither their response nor their failure is
    // ever confused with the app.
    if (isNetworkOnlyPath(url.pathname)) {
      return;
    }
    event.respondWith(networkFirstForNavigation(request, url));
    return;
  }

  if (!isCacheable(request, url)) {
    return;
  }

  event.respondWith(
    isImmutableAsset(url) ? cacheFirst(request) : staleWhileRevalidate(request),
  );
});

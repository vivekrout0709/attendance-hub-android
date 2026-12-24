const CACHE_NAME = "attendance-hub-shell-v11";
const APP_SHELL = [
  "./index.html",
  "./attendance.html",
  "./history.html",
  "./signup.html",
  "./admin.html",
  "./css/style.css",
  "./css/student-redesign.css",
  "./css/mockup.css",
  "./assets/images/student-mascot.webp",
  "./assets/images/student-mascot-male.webp",
  "./js/pwa.js",
  "./js/cache.js",
  "./js/student-ui.js",
  "./js/weather-theme.js",
  "./js/mockup.js",
  "./js/attendance.js",
  "./js/firebase.js",
  "./js/auth.js",
  "./js/signup.js",
  "./js/history.js",
  "./js/admin.js",
  "./manifest.webmanifest",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/lottie/login.json",
  "./assets/lottie/attendance-loader.json",
  "./assets/lottie/offline.json",
  "./assets/lottie/attendance-hub-offline.json",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).then((response) => {
      const copy = response.clone();
      caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      return response;
    }).catch(async () => {
      const cached = await caches.match(request);
      return cached || caches.match("./index.html");
    }));
    return;
  }

  // Network-first for same-origin assets keeps deployed fixes current; cache is the offline fallback.
  event.respondWith(fetch(request).then((response) => {
    if (response && response.ok) {
      const copy = response.clone();
      caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
    }
    return response;
  }).catch(() => caches.match(request)));
});

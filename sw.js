/* 앱 껍질과 샘플 데이터(js)를 기기에 남겨, 한 번 연 뒤에는 인터넷 없이도 열리게 합니다. */
const CACHE = "landsim-shell-v7";
const SHELL = [
  "./",
  "./index.html",
  "./style.css",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-192.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./js/app.js",
  "./js/config.js",
  "./js/presets.js",
  "./js/engine.js",
  "./js/geom.js",
  "./js/drawing.js",
  "./js/view3d.js",
  "./js/pf.js",
  "./js/pf_adapt.js",
  "./js/cost.js",
  "./js/ifc.js",
  "./js/zip.js",
  "./js/lookup.js",
  "./js/regions.js",
  "./js/collect.js",
  "./js/surround.js",
  "./js/looks.js",
  "./js/buildsched.js",
  "./js/facade.js",
  "./img/looks/ref-brick.jpg",
  "./img/looks/ref-stone.jpg",
  "./img/looks/ref-bronze.jpg",
  "./vendor/three/three.module.min.js",
  "./vendor/three/addons/controls/OrbitControls.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put("./index.html", copy)).catch(() => {});
        return res;
      }).catch(() => caches.match("./index.html"))
    );
    return;
  }
  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(req)))
  );
});

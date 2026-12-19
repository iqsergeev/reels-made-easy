/*
 * xReels: минимальный service worker для случая, когда сети нет (1.327).
 * Запоминает только страницу-заглушку /offline.html и иконку. Навигацию отдаёт в сеть как есть;
 * заглушку показывает только если сетевой запрос упал. HTML, JS и API приложения не кэширует,
 * поэтому новые выкладки не залипают. При новой версии заглушки подними CACHE_VERSION.
 */
var CACHE_VERSION = "v1";
var CACHE_NAME = "xreels-offline-" + CACHE_VERSION;
var OFFLINE_URL = "/offline.html";
var PRECACHE = [OFFLINE_URL, "/favicon.svg?v=339"];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(function (cache) {
        return cache.addAll(
          PRECACHE.map(function (url) {
            return new Request(url, { cache: "reload" });
          }),
        );
      })
      .then(function () {
        return self.skipWaiting();
      }),
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(
          keys
            .filter(function (key) {
              return key.indexOf("xreels-offline-") === 0 && key !== CACHE_NAME;
            })
            .map(function (key) {
              return caches.delete(key);
            }),
        );
      })
      .then(function () {
        return self.clients.claim();
      }),
  );
});

self.addEventListener("fetch", function (event) {
  var request = event.request;
  // Только переходы по страницам (GET). Всё остальное - как без service worker.
  if (request.method !== "GET" || request.mode !== "navigate") return;
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf("/api/") === 0 || url.pathname === "/mcp") return;

  event.respondWith(
    fetch(request).catch(function () {
      return caches.open(CACHE_NAME).then(function (cache) {
        return cache.match(OFFLINE_URL).then(function (cached) {
          return (
            cached ||
            new Response("Сайт временно недоступен, скоро вернёмся", {
              status: 503,
              headers: { "content-type": "text/plain; charset=utf-8" },
            })
          );
        });
      });
    }),
  );
});

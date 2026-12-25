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

/*
 * Уведомления о готовности видео (Web Push). Заголовок «Видео готово - от OKI», иконка xReels.
 * Нажатие открывает «Мой контент»: фокусирует открытую вкладку xreels.one или открывает новую.
 */
var PUSH_CONTENT_URL = "/cabinet?section=content";

self.addEventListener("push", function (event) {
  var data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : "" };
  }
  var url = (data.data && data.data.url) || data.url || PUSH_CONTENT_URL;
  var title = data.title || "Видео готово - от OKI";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: data.icon || "/icon-192.png",
      badge: data.badge || "/favicon-192.png",
      tag: data.tag || "xreels-video-ready",
      renotify: false,
      data: { url: url },
    }),
  );
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var target = (event.notification.data && event.notification.data.url) || PUSH_CONTENT_URL;
  var targetUrl = new URL(target, self.location.origin);
  if (targetUrl.origin !== self.location.origin) targetUrl = new URL(PUSH_CONTENT_URL, self.location.origin);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        var client = list[i];
        var clientUrl = new URL(client.url);
        if (clientUrl.origin !== self.location.origin) continue;
        var go = function (c) {
          if ("navigate" in c && c.url !== targetUrl.href) {
            return c.navigate(targetUrl.href).then(
              function (nc) {
                return nc && "focus" in nc ? nc.focus() : c.focus();
              },
              function () {
                return c.focus();
              },
            );
          }
          return c.focus();
        };
        return go(client);
      }
      return self.clients.openWindow(targetUrl.href);
    }),
  );
});

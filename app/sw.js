"use strict";
importScripts("queue.js");
var CACHE = "rec-v40", SHELL = ["./", "queue.js", "manifest.json", "icon-192.png", "icon-512.png"];
self.addEventListener("install", function (e) { e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
// من النت الأول عشان التحديثات توصل، ولو مفيش نت أو بطيء من المحفوظ
self.addEventListener("fetch", function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  var key = url.origin + url.pathname;
  var net = fetch(req).then(function (r) {
    if (r.ok) { var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(key, copy); }); }
    return r;
  });
  e.respondWith(caches.match(key).then(function (hit) {
    if (!hit) return net;
    var slow = new Promise(function (ok) { setTimeout(function () { ok(hit); }, 2500); });
    return Promise.race([net.catch(function () { return hit; }), slow]);
  }));
});
self.addEventListener("sync", function (e) {
  if (e.tag !== "rec") return;
  e.waitUntil(RecQueue.meta("auth").then(function (a) {
    if (!a) return;
    return RecQueue.flush(a).finally(function () {
      return self.clients.matchAll().then(function (cs) { cs.forEach(function (c) { c.postMessage("queue"); }); });
    });
  }));
});

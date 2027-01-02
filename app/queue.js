// قائمة الانتظار: مشتركة بين الصفحة وعامل الخدمة. مفيش أي بيانات أو عناوين في الملف ده.
(function (root) {
  "use strict";
  var dbp = null;
  function db() {
    if (!dbp) dbp = new Promise(function (ok, no) {
      var r = indexedDB.open("rec", 1);
      r.onupgradeneeded = function () { r.result.createObjectStore("queue", { keyPath: "rid" }); r.result.createObjectStore("meta"); };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { dbp = null; no(r.error); };
    });
    return dbp;
  }
  function tx(store, mode, fn) {
    return db().then(function (d) {
      return new Promise(function (ok, no) {
        var t = d.transaction(store, mode), out = fn(t.objectStore(store));
        t.oncomplete = function () { ok(out && out.result); };
        t.onerror = t.onabort = function () { no(t.error); };
      });
    });
  }
  var Q = {
    meta: function (k) { return tx("meta", "readonly", function (s) { return s.get(k); }); },
    setMeta: function (k, v) { return tx("meta", "readwrite", function (s) { s.put(v, k); }); },
    all: function () { return tx("queue", "readonly", function (s) { return s.getAll(); }).then(function (a) { return a.sort(function (x, y) { return x.created - y.created; }); }); },
    get: function (rid) { return tx("queue", "readonly", function (s) { return s.get(rid); }); },
    put: function (it) { return tx("queue", "readwrite", function (s) { s.put(it); }); },
    del: function (rid) { return tx("queue", "readwrite", function (s) { s.delete(rid); }); },
    lock: function (fn) { return root.navigator.locks ? root.navigator.locks.request("rec-flush", fn) : fn(); },
    call: function (auth, req) {
      var body = Object.assign({}, req);
      if (auth.init) body.init = auth.init; else if (auth.key) body.key = auth.key;
      var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 150000);
      return fetch(auth.api, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ app: body }), signal: ctl.signal })
        .then(function (r) { return r.json(); }).finally(function () { clearTimeout(t); });
    },
    // بيبعت المنتظر بالترتيب. بيرمي خطأ لو النت وقع، عشان المتصفح يعيد المحاولة.
    flush: function (auth) {
      return Q.lock(function () {
        return Q.all().then(function (items) {
          function next() {
            var it = items.filter(function (x) { return x.status === "waiting"; })[0];
            if (!it) return Promise.resolve();
            var queued = it.tried || it.offline;
            it.tried = true; it.offline = true;
            return Q.put(it).then(function () {
              return Q.call(auth, Object.assign({}, it.req, { action: "submit", rid: it.rid, queued: !!queued }));
            }).then(function (r) {
              // الرد ماوصلش للبوت أو البوت مشغول: يفضل منتظر
              if (!r.ok && (r.error === "running" || r.error === "busy" || r.error === "auth")) throw new Error(r.error);
              it.result = r;
              if (r.ok && !r.failed) {
                it.status = it.req.send && it.req.shown && !r.sent ? "unsent" : "done";
                it.req.tx = it.req.inv = undefined;
              } else it.status = "review";
              items = items.filter(function (x) { return x.rid !== it.rid; });
              return Q.put(it).then(next);
            });
          }
          return next();
        });
      });
    }
  };
  root.RecQueue = Q;
})(self);

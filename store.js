/* Couche de données du planning : remplace l'API de Claude par Supabase.
   Expose window.claude.use('db') et window.claude.use('user') avec la même forme
   que la page d'origine (doc().set/update/delete, collection().onSnapshot). */
(function () {
  "use strict";
  var cfg = window.PLANNING_CONFIG || {};
  var sb = window.supabase.createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true }
  });
  var cache = {};   // collection -> { id: data }
  var subs = {};    // collection -> [{ ok, ko }]
  var channel = null;

  function copy(o) { return JSON.parse(JSON.stringify(o || {})); }
  function emit(coll) {
    var m = cache[coll] || {};
    var snap = { docs: Object.keys(m).map(function (id) {
      return { id: id, data: function () { return copy(m[id]); } };
    }) };
    (subs[coll] || []).forEach(function (s) { try { s.ok(snap); } catch (e) { console.error(e); } });
  }
  function load(coll) {
    return sb.from("docs").select("id,data").eq("coll", coll).then(function (r) {
      if (r.error) throw r.error;
      var m = {};
      r.data.forEach(function (row) { m[row.id] = row.data || {}; });
      cache[coll] = m;
      emit(coll);
    });
  }
  function reloadAll() {
    Object.keys(subs).forEach(function (c) { load(c).catch(function () {}); });
  }
  function ensureChannel() {
    if (channel) return;
    channel = sb.channel("docs-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "docs" }, function (p) {
        var row = p.eventType === "DELETE" ? p.old : p.new;
        if (!row || !row.coll || !subs[row.coll]) { reloadAll(); return; }
        var m = cache[row.coll] = cache[row.coll] || {};
        if (p.eventType === "DELETE") delete m[row.id]; else m[row.id] = row.data || {};
        emit(row.coll);
      })
      .subscribe(function (status) {
        if (status === "SUBSCRIBED") reloadAll();
      });
  }
  // Téléphone mis en veille : on relit tout au retour.
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") reloadAll();
  });
  window.addEventListener("online", reloadAll);

  function split(path) {
    var i = path.indexOf("/");
    return { coll: path.slice(0, i), id: path.slice(i + 1) };
  }
  function write(coll, id, data) {
    return sb.from("docs").upsert({ coll: coll, id: id, data: data }).then(function (r) {
      if (r.error) throw r.error;
      (cache[coll] = cache[coll] || {})[id] = copy(data);
      emit(coll);
    });
  }

  var db = {
    doc: function (path) {
      var p = split(path);
      return {
        set: function (data) { return write(p.coll, p.id, copy(data)); },
        update: function (patch) {
          var cur = (cache[p.coll] || {})[p.id] || {};
          return write(p.coll, p.id, Object.assign(copy(cur), copy(patch)));
        },
        delete: function () {
          return sb.from("docs").delete().match({ coll: p.coll, id: p.id }).then(function (r) {
            if (r.error) throw r.error;
            if (cache[p.coll]) delete cache[p.coll][p.id];
            emit(p.coll);
          });
        }
      };
    },
    collection: function (coll) {
      return {
        onSnapshot: function (ok, ko) {
          (subs[coll] = subs[coll] || []).push({ ok: ok, ko: ko || function () {} });
          ensureChannel();
          load(coll).catch(function (e) { console.error(e); (ko || function () {})(e); });
          return function () {};
        }
      };
    }
  };

  var editorCheck = null;
  var user = {
    canEdit: function () {
      if (!editorCheck) editorCheck = sb.auth.getSession().then(function (s) {
        if (!s.data.session) return false;
        return sb.rpc("est_editeur").then(function (r) { return !r.error && r.data === true; });
      });
      return editorCheck;
    },
    me: function () {
      return sb.auth.getSession().then(function (s) {
        var u = s.data.session && s.data.session.user;
        return u ? { email: u.email } : null;
      });
    }
  };

  window.claude = { use: function (what) {
    if (!cfg.url || !cfg.anonKey) return Promise.resolve(null);
    return Promise.resolve(what === "db" ? db : what === "user" ? user : null);
  } };

  /* ---------- connexion de l'éditeur ---------- */
  window.planningAuth = {
    session: function () { return sb.auth.getSession().then(function (s) { return s.data.session; }); },
    login: function (email, pass) {
      return sb.auth.signInWithPassword({ email: email, password: pass }).then(function (r) {
        if (r.error) throw r.error;
      });
    },
    signup: function (email, pass) {
      return sb.auth.signUp({ email: email, password: pass,
        options: { emailRedirectTo: location.origin + location.pathname } }).then(function (r) {
        if (r.error) throw r.error;
        return r.data;
      });
    },
    logout: function () { return sb.auth.signOut(); }
  };
})();

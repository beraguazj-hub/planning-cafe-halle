/* Couche de données du planning : remplace l'API de Claude par Supabase.
   Expose window.claude.use('db') et window.claude.use('user') avec la même forme
   que la page d'origine (doc().set/update/delete, collection().onSnapshot). */
(function () {
  "use strict";
  var cfg = window.PLANNING_CONFIG || {};
  var sb = window.supabase.createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true }
  });
  try { if (localStorage.getItem("acces-equipe")) window.PLANNING_MOI = JSON.parse(localStorage.getItem("planning-moi") || "null") || undefined; } catch (e) {}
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
  // Mode : "editeur" (connecté, lecture directe + direct) ou "equipe" (code commun, lecture par la fonction lire_planning)
  var modeP = null;
  function mode() {
    if (!modeP) modeP = sb.auth.getSession().then(function (s) {
      if (!s.data.session) return "equipe";
      return sb.rpc("est_editeur").then(function (r) { return !r.error && r.data === true ? "editeur" : "equipe"; });
    });
    return modeP;
  }
  function acces() {
    try { return JSON.parse(localStorage.getItem("acces-equipe") || "null"); } catch (e) { return null; }
  }
  var teamP = null;
  function loadTeam() {
    if (teamP) return teamP;
    var a = acces();
    if (!a) { showGate(); return Promise.reject({ code: "ACCES" }); }
    teamP = sb.rpc("lire_planning", { p_nom: a.nom, p_mdp: a.mdp }).then(function (r) {
      teamP = null;
      if (r.error) {
        if (/acces/i.test(r.error.message || "")) { try { localStorage.removeItem("acces-equipe"); localStorage.removeItem("planning-moi"); } catch (e) {} window.PLANNING_MOI = undefined; showGate(); }
        throw r.error;
      }
      var by = {};
      r.data.forEach(function (row) { (by[row.coll] = by[row.coll] || {})[row.id] = row.data || {}; });
      // Identifiant personnel : le profil de la personne est imposé (elle ne peut pas choisir quelqu'un d'autre)
      var moi = by.moi && Object.keys(by.moi)[0];
      if (moi && (!window.PLANNING_MOI || window.PLANNING_MOI.id !== moi)) {
        window.PLANNING_MOI = { id: moi, nom: by.moi[moi].nom || "" };
        try { localStorage.setItem("moi", moi); localStorage.setItem("planning-moi", JSON.stringify(window.PLANNING_MOI)); } catch (e) {}
        try { window.dispatchEvent(new Event("planning-moi")); } catch (e) {}
      }
      Object.keys(subs).forEach(function (c) {
        var next = by[c] || {};
        if (JSON.stringify(next) !== JSON.stringify(cache[c] || null)) { cache[c] = next; emit(c); }
      });
    }, function (e) { teamP = null; throw e; });
    return teamP;
  }
  function load(coll) {
    return mode().then(function (m) {
      if (m === "equipe") return loadTeam();
      ensureChannel();
      return sb.from("docs").select("id,data").eq("coll", coll).then(function (r) {
        if (r.error) throw r.error;
        var mm = {};
        r.data.forEach(function (row) { mm[row.id] = row.data || {}; });
        cache[coll] = mm;
        emit(coll);
      });
    });
  }
  // L'équipe n'a pas le direct : on relit toutes les minutes.
  setInterval(function () {
    mode().then(function (m) { if (m === "equipe" && document.visibilityState === "visible") loadTeam().catch(function () {}); });
  }, 60000);
  function showGate() {
    var g = document.getElementById("gate");
    if (g) { g.hidden = false; var n = document.getElementById("gate-nom"); if (n) n.focus(); }
  }
  window.planningAcces = {
    entrer: function (nom, mdp) {
      return sb.rpc("lire_planning", { p_nom: nom, p_mdp: mdp }).then(function (r) {
        if (r.error) throw r.error;
        localStorage.setItem("acces-equipe", JSON.stringify({ nom: nom, mdp: mdp }));
      });
    },
    // Rappels (poubelles) sur le téléphone de la personne connectée
    abonner: function (abo) {
      var a = acces();
      if (!a) return Promise.reject(new Error("acces"));
      return sb.rpc("abonner_rappels", { p_nom: a.nom, p_mdp: a.mdp, p_abo: abo }).then(function (r) { if (r.error) throw r.error; });
    },
    oublier: function () { try { localStorage.removeItem("acces-equipe"); localStorage.removeItem("planning-moi"); } catch (e) {} },
    // Demande de congés ou d'heures sup : par le code commun (équipe) ou directement (responsable)
    demande: function (data) {
      return mode().then(function (m) {
        if (m === "editeur") {
          var id = new Date().toISOString().replace(/\D/g, "").slice(0, 14) + "-" + Math.random().toString(16).slice(2, 8);
          return db.doc("demandes/" + id).set(Object.assign({}, data, { statut: "attente", cree: new Date().toISOString() }));
        }
        var a = acces();
        if (!a) { showGate(); throw new Error("acces"); }
        return sb.rpc("envoyer_demande", { p_nom: a.nom, p_mdp: a.mdp, p_data: data }).then(function (r) { if (r.error) throw r.error; });
      });
    }
  };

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

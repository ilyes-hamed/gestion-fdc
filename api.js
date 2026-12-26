/* Routeur local : reproduit l'API du serveur (server.py) mais tout s'exécute sur le téléphone. */
(function (root) {
  "use strict";
  const req = (m) => (typeof require !== "undefined" ? require(m) : null);
  const E = root.FDCEngine || req("./engine.js");
  const { Core, UserError, ValueError } = root.FDCCore || req("./core.js");
  const Sheet = root.FDCPdfSheet || req("./pdfsheet.js");
  const PdfText = root.FDCPdfText || req("./pdftext.js");

  const need = (o, k) => { if (o === null || o === undefined || o[k] === undefined) throw new ValueError(`champ manquant : ${k}`); return o[k]; };
  const I = (v) => { if (v === null || v === undefined) throw new ValueError("entier manquant"); return Core_toInt(v); };
  const Core_toInt = root.FDCCore ? root.FDCCore.toInt : req("./core.js").toInt;

  class App {
    constructor(store) { this.store = store; this.core = new Core(); this.saved = null; this.chain = Promise.resolve(); this.persistError = null; }

    async init() {
      await this.store.open();
      const text = await this.store.loadMain();
      const c = this.core;
      const bks = await this.store.listBackups();
      let text2 = text;
      if (text) {
        try { c.load(text); c._seed(); c.commit(); }
        catch (e) {                                       // données principales illisibles : on repart de la dernière sauvegarde
          const names = bks.map((b) => b.name).sort().reverse();
          let ok = false;
          for (const n of names) {
            try { const t = await this.store.getBackup(n); if (!t) continue; c.load(t); c._seed(); c.commit(); text2 = null; ok = true; c.audit("recovery", `Données principales illisibles : reprise depuis ${n}`); c.commit(); this.recovered = n; break; } catch (e2) { /* essai suivant */ }
          }
          if (!ok) throw new Error("Les données enregistrées sont illisibles et aucune sauvegarde n'est utilisable.");
        }
      } else { c.init(); }
      for (const b of bks) c.bk.set(b.name, { size: b.size, mtime: b.mtime, data: null, fresh: false });
      this.saved = text2 === null ? null : text2;
      if (c.settings().backup_on_start && c.day_t.length) { c.backup("demarrage"); }
      await this.persist();
      try { this.persistent = await this.store.persistent(); } catch (e) { this.persistent = false; }
    }

    async persist() {
      const c = this.core;
      if (c.committed !== this.saved) { await this.store.saveMain(c.committed); this.saved = c.committed; }
      for (const [name, e] of c.bk) {
        if (e.fresh) { await this.store.putBackup(name, e.size, e.mtime, e.data); e.fresh = false; e.data = null; }
      }
      if (c.bkRemoved && c.bkRemoved.size) { for (const n of [...c.bkRemoved]) { await this.store.deleteBackup(n); c.bkRemoved.delete(n); } }
    }

    // Exécute une requête, une à la fois (comme le verrou du serveur Python). Retourne {status, body}.
    call(method, path, query, body, raw) {
      const run = async () => {
        const c = this.core;
        try {
          const out = await this._dispatch(method, path, query || {}, body || {}, raw);
          try { await this.persist(); this.persistError = null; }
          catch (e) {
            this.persistError = e;
            return { status: 507, body: { error: "Enregistrement impossible sur cet appareil (espace plein ou stockage bloqué). Libérez de la place puis recommencez : " + (e && e.message || e) } };
          }
          return { status: 200, body: out };
        } catch (e) {
          try { c.rollback(); } catch (e2) { /* ignoré */ }
          if (e instanceof UserError) return { status: 400, body: { error: e.message } };
          if (e instanceof ValueError || e instanceof TypeError) return { status: 400, body: { error: `Requête incomplète ou invalide (${e.name}: ${e.message}).` } };
          return { status: 500, body: { error: "Erreur interne : " + (e && e.message || e) } };
        }
      };
      const p = this.chain.then(run, run);
      this.chain = p.then(() => {}, () => {});
      return p;
    }

    async _dispatch(method, path, q, b, raw) {
      const c = this.core, key = method + " " + path;
      switch (key) {
        case "GET /api/ping": return { app: "gestion-fdc", version: E.VERSION, platform: "mobile" };
        case "GET /api/state": return c.state(need(q, "date"));
        case "GET /api/days": return { days: c.days() };
        case "GET /api/versions": return { versions: c.plan_versions(need(q, "date")) };
        case "GET /api/plan": return c.plan_view(I(need(q, "id")));
        case "GET /api/reports": return c.reports_overview(need(q, "date"));
        case "GET /api/audit": return { log: c.audit_log() };
        case "GET /api/settings": return c.settings();
        case "GET /api/backups": return { backups: c.backups() };
        case "POST /api/settings": return c.set_settings(b);
        case "POST /api/fdc/add": c.fdc_add(need(b, "name")); return { fdc: c.fdc_list() };
        case "POST /api/fdc/rename": c.fdc_rename(I(need(b, "id")), need(b, "name")); return { fdc: c.fdc_list() };
        case "POST /api/fdc/lang": c.fdc_lang(I(need(b, "id")), need(b, "lang")); return { fdc: c.fdc_list() };
        case "POST /api/fdc/active": c.fdc_active(I(need(b, "id")), need(b, "active")); return { fdc: c.fdc_list() };
        case "POST /api/bed": c.set_bed(need(b, "number"), need(b, "bed")); return { rooms: c.rooms() };
        case "POST /api/beds/confirm": c.confirm_beds(); return { rooms: c.rooms() };
        case "POST /api/day/presence": c.set_presence(need(b, "date"), b.today, b.tomorrow); return { ok: true };
        case "POST /api/day/forecast": return c.set_forecast(need(b, "date"), b.rooms);
        case "POST /api/day/options": {
          const kw = {};
          for (const k of ["strict", "pc_on", "pc_tasks", "pc_fdc", "floor_pref", "bed_checked", "excl_checked"]) if (k in b) kw[k] = b[k];
          c.set_options(need(b, "date"), kw); return { ok: true };
        }
        case "POST /api/day/exclude": c.set_excluded(need(b, "date"), need(b, "number"), need(b, "excluded")); return { ok: true };
        case "POST /api/day/exclude/ack": c.ack_exclusion(need(b, "date"), need(b, "number")); return { ok: true };
        case "GET /api/archives": return { archives: c.archives() };
        case "GET /api/archive": return c.archive(I(need(q, "id")));
        case "POST /api/day/reports": return c.set_reports(need(b, "date"), b.rooms || [], !!b.done);
        case "POST /api/day/finish": return c.finish_day(need(b, "date"), b.keep_team === undefined ? true : !!b.keep_team, b.keep_excl === undefined ? true : !!b.keep_excl);
        case "POST /api/day/reopen": c.reopen_day(need(b, "date")); return { ok: true };
        case "POST /api/reset": {
          const r = c.reset(b.scope, b.confirm, !!b.delete_backups);
          await this.store.clearFiles();
          return r;
        }
        case "POST /api/day/carry/done": return c.carry_done(need(b, "date"));
        case "POST /api/day/carry/apply": return c.apply_carry(need(b, "date"));
        case "POST /api/room/cat": c.room_set_cat(need(b, "date"), need(b, "number"), need(b, "cat")); return { ok: true };
        case "POST /api/room/add": c.room_add(need(b, "date"), need(b, "number"), need(b, "cat")); return { ok: true };
        case "POST /api/room/remove": c.room_remove(need(b, "date"), need(b, "number")); return { ok: true };
        case "POST /api/room/ack": c.room_ack(need(b, "date"), need(b, "number")); return { ok: true };
        case "POST /api/import": return await this._import(q, raw);
        case "POST /api/plan/generate": return c.generate(need(b, "date"), b.reported, b.seed, !!b.keep_locks);
        case "POST /api/plan/move": return c.plan_move(I(need(b, "id")), need(b, "room"), need(b, "to"));
        case "POST /api/plan/move_many": return c.plan_move_many(I(need(b, "id")), need(b, "rooms"), need(b, "to"));
        case "POST /api/plan/assign": return c.plan_assign_unassigned(I(need(b, "id")), need(b, "room"), need(b, "to"));
        case "POST /api/plan/report": return c.plan_set_report(I(need(b, "id")), need(b, "room"), !!need(b, "reported"));
        case "POST /api/plan/pc": return c.plan_set_pc(I(need(b, "id")), need(b, "fdc"));
        case "POST /api/plan/autoreport": return c.plan_auto_report(I(need(b, "id")));
    case "POST /api/plan/todo": return c.plan_set_todo(I(need(b, "id")), need(b, "todo"));
        case "POST /api/plan/passe": return c.plan_set_passe(I(need(b, "id")), need(b, "passe"));
        case "POST /api/plan/rebalance": return c.plan_rebalance(I(need(b, "id")), b.keep_manual === undefined ? true : !!b.keep_manual, b.seed);
        case "POST /api/plan/validate": return c.plan_validate(I(need(b, "id")));
        case "POST /api/plan/newversion": return c.plan_new_version(need(b, "date"));
        case "POST /api/plan/discard": c.plan_discard(I(need(b, "id"))); return { ok: true };
        case "POST /api/backup": return { name: c.backup("manuelle") };
        case "POST /api/restore": {
          const name = need(b, "name"), e = c.bk.get(name);
          if (e && (e.data === null || e.data === undefined)) e.data = await this.store.getBackup(name);
          const r = c.restore(name);
          return r;
        }
        case "GET /api/export": return { text: c.export_all() };
        case "POST /api/import-backup": return c.import_export(typeof raw === "string" ? raw : new TextDecoder().decode(raw));
        default: throw new UserError("Fonction inconnue.");
      }
    }

    async _import(q, raw) {
      const c = this.core, date = need(q, "date");
      c.import_precheck(date);
      let parsed;
      const keep = new Uint8Array(raw).slice();          // pdf.js « consomme » le tampon qu'on lui donne : on en garde une copie
      try { parsed = E.parseLines(await PdfText.extractLines(new Uint8Array(raw).slice())); }
      catch (e) { throw new UserError("Ce fichier n'est pas un PDF lisible. Importez le rapport « Détails du ménage » au format PDF."); }
      const res = c.import_parsed(date, q.name || "rapport.pdf", parsed, q.confirm === "1");
      if (res.ok) { const f = c.day_file_t[c.day_file_t.length - 1]; await this.store.putFile(f.id, keep); }
      return res;
    }

    // PDF des feuilles : génération locale ; renvoie {status, data(Uint8Array), fname} ou {status, body}
    pdf(q) {
      const run = async () => {
        try {
          const c = this.core;
          const plan = c.plan_view(I(need(q, "id")));
          const names = {}; for (const f of c.fdc_list()) names[f.id] = f.name;
          let sheets = Sheet.buildSheets(plan, names);
          const only = q.fdc !== undefined && q.fdc !== "" && q.fdc !== "all";
          if (only) { sheets = sheets.filter((s) => s.fdc === I(q.fdc)); if (!sheets.length) throw new UserError("Cette personne n'a pas de feuille dans cette répartition."); }
          const data = await Sheet.makePdf(sheets, c.settings().hotel);
          if (plan.status === "validated") { c.mark_sheets(plan.date); await this.persist(); }
          const fname = `FDC_${plan.date}_v${plan.version}_${only ? sheets[0].name : "toutes"}.pdf`.replace(/[^\p{L}\p{N}._-]/gu, "");
          return { status: 200, data, fname };
        } catch (e) {
          if (e instanceof UserError) return { status: 400, body: { error: e.message } };
          if (e instanceof ValueError || e instanceof TypeError) return { status: 400, body: { error: `Requête incomplète ou invalide (${e.name}: ${e.message}).` } };
          return { status: 500, body: { error: "Erreur interne : " + (e && e.message || e) } };
        }
      };
      const p = this.chain.then(run, run);
      this.chain = p.then(() => {}, () => {});
      return p;
    }
  }

  const api = { App };
  root.FDCApi = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof self !== "undefined" ? self : globalThis);

/* Logique applicative (port de core.py) : tables en mémoire + sauvegarde durable gérée par store.js (IndexedDB).
   Tout reste sur le téléphone ; rien n'est envoyé sur Internet. */
(function (root) {
  "use strict";
  const E = root.FDCEngine || (typeof require !== "undefined" ? require("./engine.js") : null);

  const DEFAULT_PC_TASKS = ["Nettoyer l'accueil (comptoir, sol, vitres)", "Passer l'aspirateur (hall, couloirs, escaliers)", "Toilettes du bas (réception)",
    "Salle du petit-déjeuner : nettoyer et remettre en ordre", "Ascenseurs : nettoyer miroirs, sol et boutons", "Essuyer les surfaces et le mobilier du hall",
    "Vitres et portes d'entrée", "Poubelles intérieures", "Poubelles côté parking"];
  const INIT_TWIN = new Set([101, 102, 103, 106, 108, 109, 110]);
  const INIT_DBL = new Set([104, 105, 107, 111, 112, 114, 115, 116, 117, 118, 119, 120, 122]);
  const INIT_UNSURE = new Set([116, 117, 119]);
  const TABLES = ["fdc", "room", "day", "day_room", "exclusion", "day_file", "plan", "carry", "archive", "audit"];

  class UserError extends Error { constructor(m) { super(m); this.name = "UserError"; } }
  class ValueError extends Error { constructor(m) { super(m); this.name = "ValueError"; } }

  const pad = (n, w = 2) => String(n).padStart(w, "0");
  function now() {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  function stamp() {
    const d = new Date();
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  }
  const jp = (s) => JSON.parse(s);
  const js = (o) => JSON.stringify(o);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  function toInt(v) {
    if (typeof v === "number" && Number.isFinite(v)) return Math.trunc(v);
    if (typeof v === "boolean") return v ? 1 : 0;
    if (typeof v === "string" && /^\s*[+-]?\d+\s*$/.test(v)) return parseInt(v, 10);
    throw new ValueError(`invalid literal for int(): ${JSON.stringify(v)}`);
  }
  const toFloat = (v) => { const x = typeof v === "string" ? (v.trim() === "" ? NaN : Number(v)) : Number(v); if (!Number.isFinite(x)) throw new ValueError("could not convert to float"); return x; };
  const pyDumps = (o) => Array.isArray(o) ? "[" + o.map(pyDumps).join(", ") + "]"
    : (o && typeof o === "object") ? "{" + Object.keys(o).map((k) => JSON.stringify(k) + ": " + pyDumps(o[k])).join(", ") + "}" : JSON.stringify(o);
  const pyRepr = (x) => x === null || x === undefined ? "None" : x === true ? "True" : x === false ? "False" : typeof x === "string" ? `'${x}'` : String(x);
  const pyList = (a) => "[" + a.map(pyRepr).join(", ") + "]";
  const asciiLower = (s) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
  const byNum = (a, b) => a.number - b.number;
  const SL = (l) => (l === "en" ? l : "fr");      // langue d'une feuille : fr (défaut) ou en

  class Core {
    constructor() {
      this.seq = {};
      this._reset_tables();
      this.settings_t = {};
      this.bk = new Map();           // sauvegardes : nom -> {size, mtime, data|null, fresh}
      this.committed = null;
    }
    _reset_tables() { for (const t of TABLES) this[t + "_t"] = []; }
    nid(t) { this.seq[t] = (this.seq[t] || 0) + 1; return this.seq[t]; }

    // ------------------------------------------------------------ persistance (mémoire <-> texte)
    dump() { const o = { v: 1, seq: this.seq, settings: this.settings_t }; for (const t of TABLES) o[t] = this[t + "_t"]; return js(o); }
    load(text) {
      const o = jp(text);
      this.seq = o.seq || {};
      this.settings_t = o.settings || {};
      for (const t of TABLES) this[t + "_t"] = o[t] || [];
      this._migrate();
    }
    commit() { this.committed = this.dump(); }
    rollback() { if (this.committed) this.load(this.committed); }
    init() { this._migrate(); this._seed(); this.commit(); }

    _migrate() {
      for (const d of this.day_t) {
        if (d.finished_at === undefined) d.finished_at = null;
        if (d.sheets_at === undefined) d.sheets_at = null;
        if (d.report_sel === undefined) d.report_sel = [];
        if (d.report_done === undefined) d.report_done = 0;
        if (d.floor_pref === undefined) d.floor_pref = {};
      }
      for (const r of this.room_t) if (r.bed_dirty === undefined) r.bed_dirty = 0;
    }

    audit(action, detail = "") { this.audit_t.push({ id: this.nid("audit"), ts: now(), action, detail }); }

    _seed() {
      if (!this.room_t.length) {
        for (const f of [1, 2, 3]) {
          for (const n of E.FLOOR_ROOMS[f]) {
            let bed, conf;
            if (f !== 1) { bed = "DBL"; conf = 1; }
            else if (INIT_TWIN.has(n)) { bed = "TWIN"; conf = 1; }
            else if (INIT_DBL.has(n)) { bed = "DBL"; conf = INIT_UNSURE.has(n) ? 0 : 1; }
            else { bed = null; conf = 0; }
            this.room_t.push({ number: n, floor: f, bed, bed_confirmed: conf, bed_dirty: 0 });
          }
        }
        this.audit("init", "Base créée ; 1er étage initialisé d'après la photo du livre.");
      }
      const defaults = { cap: "15", margin_pct: "10", margin_min: "2", pc_tasks: js(DEFAULT_PC_TASKS), todo_sugg: js(["Aspirer le couloir", "Descendre le linge sale", "Vérifier le mini-bar", "Réapprovisionner le chariot"]), passe_mode: "manual",
        hotel: "ibis Paris Gennevilliers", floors23_edit: "0", default_strict: "1", backup_on_start: "1", keep_backups: "40" };
      for (const k of Object.keys(defaults)) if (this.settings_t[k] === undefined) this.settings_t[k] = defaults[k];
      if (this.settings_t.pc_tasks_v2 === undefined) {          // une seule fois : ajoute les tâches usuelles du PC (parties communes) à la liste existante, sans rien retirer
        const cur = jp(this.settings_t.pc_tasks), have = new Set(cur);
        this.settings_t.pc_tasks = js(DEFAULT_PC_TASKS.filter((t) => !have.has(t)).length ? DEFAULT_PC_TASKS.concat(cur.filter((t) => !DEFAULT_PC_TASKS.includes(t))) : cur);
        this.settings_t.pc_tasks_v2 = "1";
      }
    }

    settings() {
      const s = this.settings_t;
      return { cap: parseInt(s.cap, 10), margin_pct: parseFloat(s.margin_pct), margin_min: parseInt(s.margin_min, 10),
        pc_tasks: jp(s.pc_tasks), todo_sugg: jp(s.todo_sugg), passe_mode: s.passe_mode, hotel: s.hotel, pc_units: E.PC_UNITS, version: E.VERSION,
        default_strict: s.default_strict === "1", floors23_edit: s.floors23_edit === "1", backup_on_start: s.backup_on_start === "1", keep_backups: parseInt(s.keep_backups, 10),
        data_dir: "Mémoire de cet appareil (application installée)" };
    }
    set_settings(d) {
      if ("cap" in d) {
        const c = toInt(d.cap);
        if (!(c >= 5 && c <= 30)) throw new UserError("La limite doit être comprise entre 5 et 30.");
        this._set("cap", String(c));
      }
      if ("margin_pct" in d) this._set("margin_pct", String(Math.max(0, Math.min(100, toFloat(d.margin_pct)))));
      if ("margin_min" in d) this._set("margin_min", String(Math.max(0, toInt(d.margin_min))));
      if ("todo_sugg" in d) this._set("todo_sugg", js(d.todo_sugg.map((t) => String(t).trim().slice(0, 140)).filter((t) => t).slice(0, 12)));
      if ("pc_tasks" in d) this._set("pc_tasks", js(d.pc_tasks.map((t) => String(t).trim()).filter((t) => t)));
      if ("passe_mode" in d) {
        if (d.passe_mode !== "manual" && d.passe_mode !== "sequence") throw new UserError("Mode de numéro de passe invalide.");
        this._set("passe_mode", d.passe_mode);
      }
      if ("default_strict" in d) this._set("default_strict", d.default_strict ? "1" : "0");
      if ("backup_on_start" in d) this._set("backup_on_start", d.backup_on_start ? "1" : "0");
      if ("keep_backups" in d) {
        const k = toInt(d.keep_backups);
        if (!(k >= 5 && k <= 500)) throw new UserError("Le nombre de sauvegardes automatiques conservées doit être compris entre 5 et 500.");
        this._set("keep_backups", String(k));
      }
      if ("hotel" in d) this._set("hotel", String(d.hotel).trim().slice(0, 80));
      if ("floors23_edit" in d) {
        const on = !!d.floors23_edit;
        if (!on && this.settings_t.floors23_edit === "1") {       // on désactive : les étages 2 et 3 redeviennent toujours DBL
          const ch = [];
          for (const r of this.room_t) if (r.floor !== 1 && (r.bed !== "DBL" || !r.bed_confirmed || r.bed_dirty)) { if (r.bed !== "DBL") ch.push(r.number); r.bed = "DBL"; r.bed_confirmed = 1; r.bed_dirty = 0; }
          if (ch.length) this.audit("floors23_reset", "Étages 2/3 remis en DBL : " + ch.join(", "));
        }
        this._set("floors23_edit", on ? "1" : "0");
      }
      this.audit("settings", pyDumps(d));
      this.commit();
      return this.settings();
    }
    _set(k, v) { this.settings_t[k] = v; }

    _date(d) {
      if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new UserError("Date invalide.");
      const [y, m, dd] = d.split("-").map(Number);
      const t = new Date(Date.UTC(y, m - 1, dd));
      if (y < 1 || t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== dd) throw new UserError("Date invalide.");
      return d;
    }
    static addDays(date, n) {
      const [y, m, d] = date.split("-").map(Number);
      const t = new Date(Date.UTC(y, m - 1, d + n));
      return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
    }

    // ------------------------------------------------------------ équipe
    fdc_list() {
      return clone(this.fdc_t).map((f) => Object.assign(f, { lang: SL(f.lang) })).sort((a, b) => (b.active - a.active) || (asciiLower(a.name) < asciiLower(b.name) ? -1 : asciiLower(a.name) > asciiLower(b.name) ? 1 : 0));
    }
    fdc_add(name) {
      name = (name || "").trim();
      if (!name) throw new UserError("Le nom est vide.");
      if (this.fdc_t.some((f) => f.name.toLowerCase() === name.toLowerCase())) throw new UserError(`« ${name} » existe déjà.`);
      this.fdc_t.push({ id: this.nid("fdc"), name, active: 1, lang: "fr", created: now() });
      this.audit("fdc_add", name); this.commit();
    }
    fdc_rename(fid, name) {
      name = (name || "").trim();
      if (!name) throw new UserError("Le nom est vide.");
      if (this.fdc_t.some((f) => f.name.toLowerCase() === name.toLowerCase() && f.id !== fid)) throw new UserError(`« ${name} » existe déjà.`);
      const f = this.fdc_t.find((x) => x.id === fid); if (f) f.name = name;
      this.audit("fdc_rename", `${fid} -> ${name}`); this.commit();
    }
    fdc_lang(fid, lang) {
      if (lang !== "fr" && lang !== "en") throw new UserError("Langue inconnue (fr ou en).");
      const f = this.fdc_t.find((x) => x.id === fid); if (!f) throw new UserError("Personne introuvable.");
      f.lang = lang;
      this.audit("fdc_lang", `${f.name} -> ${lang}`); this.commit();
    }
    fdc_active(fid, active) {
      const f = this.fdc_t.find((x) => x.id === fid); if (f) f.active = active ? 1 : 0;
      this.audit("fdc_active", `${fid} -> ${active ? 1 : 0}`); this.commit();
    }

    // ------------------------------------------------------------ chambres / lits
    rooms() { return clone(this.room_t).sort(byNum); }
    beds() { const o = {}; for (const r of this.room_t) o[r.number] = r.bed; return o; }
    set_bed(number, bed) {
      number = toInt(number);
      if (!E.VALID_ROOMS.has(number)) throw new UserError("Chambre inconnue.");
      if (bed !== "DBL" && bed !== "TWIN") throw new UserError("Configuration invalide.");
      if (E.floorOf(number) !== 1 && bed !== "DBL" && this.settings_t.floors23_edit !== "1") throw new UserError("Les chambres des étages 2 et 3 sont toujours DBL : impossible de les passer en Twin.");
      const r = this.room_t.find((x) => x.number === number);
      r.bed = bed; r.bed_confirmed = 1; r.bed_dirty = 1;
      this.audit("bed", `${number} -> ${bed}`); this.commit();
    }
    confirm_beds() {
      for (const r of this.room_t) if (r.bed !== null) { r.bed_confirmed = 1; r.bed_dirty = 0; }
      this.audit("beds_confirm", "Configurations du 1er étage confirmées."); this.commit();
    }

    // ------------------------------------------------------------ journée
    _day_row(date) { return this.day_t.find((d) => d.date === date) || null; }
    ensure_day(date, presence, exclusions) {
      this._date(date);
      if (this._day_row(date)) return false;
      const pres = [...new Set((presence || []).filter((f) => this.fdc_t.some((x) => x.id === f && x.active === 1)))].sort((a, b) => a - b);
      this.day_t.push({ date, import_name: null, import_at: null, report_date: null, strict: this.settings().default_strict ? 1 : 0, pc_on: 0,
        pc_tasks: [], pc_fdc: null, present_today: pres, present_tomorrow: [], tomorrow_rooms: null, bed_checked: 0, excl_checked: 0,
        created: now(), updated: now(), finished_at: null, sheets_at: null, report_sel: [], report_done: 0, floor_pref: {} });
      for (const n of (exclusions || [])) if (!this.exclusion_t.some((e) => e.date === date && e.number === n)) this.exclusion_t.push({ date, number: n, ack: 0 });
      this.audit("day_create", date); this.commit();
      return true;
    }
    _plans(date, status) { return this.plan_t.filter((p) => p.date === date && p.status === status).sort((a, b) => b.version - a.version); }
    latest_validated(date) { return this._plans(date, "validated")[0] || null; }
    current_proposal(date) { return this._plans(date, "proposal")[0] || null; }
    _editable(date) {
      const d = this._day_row(date);
      if (d && d.finished_at) throw new UserError("Cette journée est terminée et archivée. Rouvrez-la (écran « Feuilles & historique ») pour la modifier.");
      if (this.latest_validated(date) && !this.current_proposal(date))
        throw new UserError("Cette journée est validée. Cliquez sur « Modifier (nouvelle version) » pour la corriger : la version validée reste conservée.");
    }
    carry_in(date) {
      const ok = new Set(this.plan_t.filter((p) => p.status === "validated").map((p) => p.id));
      return clone(this.carry_t.filter((c) => c.void === 0 && c.consumed_by === null && c.from_date < date && ok.has(c.plan_id))).sort(byNum);
    }
    day_rooms(date) {
      return clone(this.day_room_t.filter((r) => r.date === date)).sort(byNum).map((d) => { d.floor = E.floorOf(d.number); return d; });
    }
    exclusions(date) { const o = {}; for (const e of this.exclusion_t) if (e.date === date) o[e.number] = !!e.ack; return o; }
    _excl_numbers(date) { return this.exclusion_t.filter((e) => e.date === date).map((e) => e.number).sort((a, b) => a - b); }

    state(date) {
      this.ensure_day(date);
      const day = clone(this._day_row(date));
      const prevs = this.day_t.filter((d) => d.date < date).sort((a, b) => (a.date < b.date ? 1 : -1));
      const prev = prevs[0] || null;
      const v = this.latest_validated(date);
      return {
        date, day, settings: this.settings(), fdc: this.fdc_list(), rooms: this.rooms(), day_rooms: this.day_rooms(date),
        exclusions: this.exclusions(date), carry_in: this.carry_in(date), plan: this.current_view(date),
        validated_plan: v ? this.plan_view(v.id) : null,
        forecast_from_yesterday: prev && prev.date < date ? prev.tomorrow_rooms : null,
        readiness: this.readiness(date),
        editable: !day.finished_at && !(v && !this.current_proposal(date)),
      };
    }

    set_presence(date, today, tomorrow) {
      this.ensure_day(date);
      const ids = new Set(this.fdc_t.filter((f) => f.active === 1).map((f) => f.id));
      const d = this._day_row(date);
      const norm = (l) => [...new Set(l.map(toInt).filter((i) => ids.has(i)))].sort((a, b) => a - b);
      if (today !== undefined && today !== null) {
        this._editable(date);
        d.present_today = norm(today); d.updated = now();
        this.audit("presence_today", `${date} ${pyList(today)}`);
      }
      if (tomorrow !== undefined && tomorrow !== null) {
        d.present_tomorrow = norm(tomorrow); d.updated = now();
        this.audit("presence_tomorrow", `${date} ${pyList(tomorrow)}`);
      }
      this.commit();
    }
    set_forecast(date, rooms) {
      this.ensure_day(date);
      let v;
      if (rooms === null || rooms === undefined || rooms === "") v = null;
      else { v = toInt(rooms); if (!(v >= 0 && v <= 60)) throw new UserError("La prévision doit être comprise entre 0 et 60 chambres."); }
      const d = this._day_row(date); d.tomorrow_rooms = v; d.updated = now();
      this.audit("forecast", `${date} -> ${v === null ? "None" : v}`); this.commit();
      const hasPlan = !!(this.latest_validated(date) || this.current_proposal(date));
      return { ok: true, note: "Prévision mise à jour. La répartition existante n'a pas été modifiée." + (hasPlan ? " Une nouvelle analyse des reports peut être utile." : "") };
    }
    set_options(date, kw) {
      this.ensure_day(date); this._editable(date);
      const d = this._day_row(date); const sets = [], vals = [];
      if (kw.strict !== undefined && kw.strict !== null) { d.strict = kw.strict ? 1 : 0; sets.push("strict=?"); vals.push(d.strict); }
      if (kw.pc_on !== undefined && kw.pc_on !== null) { d.pc_on = kw.pc_on ? 1 : 0; sets.push("pc_on=?"); vals.push(d.pc_on); }
      if (kw.pc_tasks !== undefined && kw.pc_tasks !== null) {
        const allowed = new Set(this.settings().pc_tasks);
        d.pc_tasks = kw.pc_tasks.filter((t) => allowed.has(t)); sets.push("pc_tasks=?"); vals.push(pyDumps(d.pc_tasks));
      }
      if ("pc_fdc" in kw) {
        const v = kw.pc_fdc;
        d.pc_fdc = (v === null || v === "" || v === 0) ? null : toInt(v); sets.push("pc_fdc=?"); vals.push(d.pc_fdc);
      }
      if (kw.floor_pref !== undefined && kw.floor_pref !== null) {
        const fp = {};
        for (const k of Object.keys(kw.floor_pref)) {
          const v = kw.floor_pref[k]; if (v === null || v === "" || v === 0) continue;
          if (![1, 2, 3].includes(toInt(v))) throw new UserError("Étage prioritaire : choisissez 1, 2 ou 3 (ou aucun).");
          if (!this.fdc_t.some((x) => x.id === toInt(k))) throw new UserError("Personne introuvable.");
          fp[String(toInt(k))] = toInt(v);
        }
        d.floor_pref = fp; sets.push("floor_pref=?"); vals.push(pyDumps(fp));
      }
      if (kw.bed_checked !== undefined && kw.bed_checked !== null) { d.bed_checked = kw.bed_checked ? 1 : 0; sets.push("bed_checked=?"); vals.push(d.bed_checked); }
      if (kw.excl_checked !== undefined && kw.excl_checked !== null) { d.excl_checked = kw.excl_checked ? 1 : 0; sets.push("excl_checked=?"); vals.push(d.excl_checked); }
      if (sets.length) { d.updated = now(); this.audit("options", `${date} ${pyList(sets)} ${pyList(vals)}`); this.commit(); }
    }

    // ------------------------------------------------------------ import (le texte du PDF est lu par pdf.js, voir api.js)
    import_precheck(date) {
      this.ensure_day(date);
      if (this.latest_validated(date) && !this.current_proposal(date)) throw new UserError("Cette journée est validée : créez d'abord une nouvelle version pour réimporter.");
    }
    import_parsed(date, name, parsed, confirm, fileId) {
      this.import_precheck(date);
      if (!parsed.rooms.length) throw new UserError(parsed.warnings.length ? parsed.warnings[0] : "Fichier illisible.");
      const existing = this.day_rooms(date);
      if (existing.length && !confirm)
        return { needs_confirm: true, message: `Une liste de ${existing.length} chambres existe déjà pour cette date. La remplacer par ce fichier ? (l'ancienne version du fichier reste archivée)` };
      this.day_file_t.push({ id: fileId || this.nid("day_file"), date, name, imported_at: now() });
      this.day_room_t = this.day_room_t.filter((r) => r.date !== date);
      const warns = parsed.warnings.slice();
      if (parsed.report_date && parsed.report_date !== date) warns.push(`Attention : le fichier est daté du ${parsed.report_date} alors que la journée choisie est le ${date}.`);
      const carry = {}; for (const c of this.carry_in(date)) carry[c.number] = c;
      const seen = new Set();
      for (const r of parsed.rooms) {
        const issues = r.issues.map((i) => [i[0], i[1]]);
        seen.add(r.number);
        const c = carry[r.number];
        if (c) {
          issues.push(["report", `Chambre reportée d'hier (${c.cat}${c.ls ? " / LS" : ""}) : présente dans le fichier du jour, comptée une seule fois.`]);
          if (r.cat && r.cat !== c.cat) issues.push(["report_cat", `La catégorie a changé depuis le report : ${c.cat} → ${r.cat} (le fichier du jour fait foi, à vérifier).`]);
        }
        this._insert_room(date, r.number, r.cat, r.ls, r.pdf_type, r.pdf_status, "import", issues);
      }
      for (const n of Object.keys(carry).map(Number)) {
        if (!seen.has(n)) this._insert_room(date, n, carry[n].cat, carry[n].ls, null, null, "report",
          [["report_absent", `Chambre ${n} reportée d'hier mais absente du fichier du jour : conservée dans la liste (elle ne doit pas être oubliée). À confirmer.`]]);
      }
      const d = this._day_row(date);
      d.import_name = name; d.import_at = now(); d.report_date = parsed.report_date; d.updated = now();
      this.audit("import", `${date} ${name} : ${parsed.rooms.length} chambres`);
      this.commit();
      return { ok: true, count: parsed.rooms.length, warnings: warns, report_date: parsed.report_date };
    }
    _insert_room(date, number, cat, ls, ptype, pstatus, source, issues) {
      this.day_room_t.push({ date, number, cat, ls: ls ? 1 : 0, pdf_type: ptype, pdf_status: pstatus, source, issues, ack: 0 });
    }
    _room(date, number) { return this.day_room_t.find((r) => r.date === date && r.number === number) || null; }
    apply_carry(date) {
      this.ensure_day(date); this._editable(date);
      const have = new Set(this.day_rooms(date).map((r) => r.number));
      const added = [];
      for (const c of this.carry_in(date)) if (!have.has(c.number)) {
        this._insert_room(date, c.number, c.cat, c.ls, null, null, "report", [["report", "Chambre reportée d'un jour précédent (ajoutée à votre demande)."]]);
        added.push(c.number);
      }
      if (added.length) this.audit("apply_carry", `${date} ${pyList(added)}`);
      this.commit();
      return { added };
    }
    room_set_cat(date, number, cat) {
      this._editable(date); number = toInt(number);
      if (cat !== "DEP" && cat !== "REC") throw new UserError("Catégorie invalide.");
      const r = this._room(date, number);
      if (!r) throw new UserError("Chambre absente de la liste.");
      r.issues = r.issues.filter((i) => i[0] !== "ambigu");
      r.ls = cat === "DEP" ? r.ls : 0; r.cat = cat;
      if (r.source === "import") r.source = "import*";
      this.audit("room_cat", `${date} ${number} -> ${cat}`); this.commit();
    }
    room_add(date, number, cat) {
      this._editable(date); number = toInt(number);
      if (!E.VALID_ROOMS.has(number)) throw new UserError(`Le numéro ${number} n'existe pas dans l'hôtel.`);
      if (cat !== "DEP" && cat !== "REC") throw new UserError("Choisissez DEP ou REC.");
      if (this._room(date, number)) throw new UserError(`La chambre ${number} est déjà dans la liste.`);
      this._insert_room(date, number, cat, 0, null, null, "manuel", []);
      this.audit("room_add", `${date} ${number} ${cat}`); this.commit();
    }
    room_remove(date, number) {
      this._editable(date); number = toInt(number);
      const row = this._room(date, number);
      const wasCarry = !!row && (row.source === "report" || (row.issues || []).some((i) => i[0] === "report" || i[0] === "report_absent"));
      this.day_room_t = this.day_room_t.filter((r) => !(r.date === date && r.number === number));
      if (wasCarry) this._carry_mark_done(date, [number]);
      this.audit("room_remove", `${date} ${number}`); this.commit();
    }
    /* Chambre reportée d'hier déjà faite (ex. notée au stylo sur le papier) : le report est soldé, plus rien à faire. */
    _carry_mark_done(date, numbers) {
      const set = new Set(numbers), done = [];
      for (const c of this.carry_t) if (c.void === 0 && c.consumed_by === null && c.from_date < date && set.has(c.number)) { c.consumed_by = date; c.done = true; done.push(c.number); }
      if (done.length) this.audit("carry_done", `${date} ${pyList(done)} déjà faites`);
      return done;
    }
    carry_done(date) {
      this.ensure_day(date); this._editable(date);
      const have = new Set(this.day_rooms(date).filter((r) => r.source !== "report").map((r) => r.number));
      const nums = this.carry_in(date).map((c) => c.number).filter((n) => !have.has(n));
      const done = this._carry_mark_done(date, nums);
      this.day_room_t = this.day_room_t.filter((r) => !(r.date === date && r.source === "report" && done.includes(r.number)));
      this.commit();
      return { done };
    }
    room_ack(date, number) {
      this._editable(date); number = toInt(number);
      const r = this._room(date, number); if (r) r.ack = 1;
      this.audit("room_ack", `${date} ${number}`); this.commit();
    }
    room_set_ls(date, number, ls) {
      this._editable(date); number = toInt(number);
      const r = this._room(date, number);
      if (!r) throw new UserError("Chambre absente de la liste.");
      if (ls && r.cat !== "DEP") throw new UserError("Une LS est toujours inscrite en départ (DEP).");
      r.ls = ls ? 1 : 0; this.commit();
    }

    // ------------------------------------------------------------ exclusions
    set_excluded(date, number, excluded) {
      this.ensure_day(date); this._editable(date); number = toInt(number);
      if (!E.VALID_ROOMS.has(number)) throw new UserError("Chambre inconnue.");
      this.exclusion_t = this.exclusion_t.filter((e) => !(e.date === date && e.number === number));
      if (excluded) this.exclusion_t.push({ date, number, ack: 0 });
      this.audit("exclusion", `${date} ${number} -> ${excluded ? 1 : 0}`); this.commit();
    }
    ack_exclusion(date, number) {
      this._editable(date); number = toInt(number);
      const e = this.exclusion_t.find((x) => x.date === date && x.number === number); if (e) e.ack = 1;
      this.commit();
    }

    // ------------------------------------------------------------ contrôles avant génération
    readiness(date) {
      const probs = [];
      const day = this._day_row(date);
      if (!day.present_today.length) probs.push({ code: "fdc", msg: "Sélectionnez au moins une femme de chambre présente aujourd'hui." });
      const rooms = this.day_rooms(date);
      if (!rooms.length) probs.push({ code: "import", msg: "Importez le fichier des chambres à nettoyer (ou ajoutez des chambres)." });
      const excl = this.exclusions(date), beds = this.beds();
      for (const r of rooms) {
        const n = r.number, codes = new Set(r.issues.map((i) => i[0]));
        if (codes.has("inconnue")) probs.push({ code: "inconnue", msg: `Chambre ${n} : numéro inconnu, à supprimer ou corriger.` });
        if (r.cat === null) probs.push({ code: "cat", msg: `Chambre ${n} : catégorie incertaine, choisissez DEP ou REC.` });
        if (!r.ack && (codes.has("doublon") || codes.has("report_absent"))) probs.push({ code: "ack", msg: `Chambre ${n} : anomalie à confirmer dans l'écran d'import.` });
        if (excl[n] === false) probs.push({ code: "excl_ack", msg: `Chambre ${n} : exclue mais présente dans le fichier. Confirmez l'exclusion (ou réactivez-la).` });
        if (excl[n] === undefined && E.VALID_ROOMS.has(n) && (beds[n] === null || beds[n] === undefined)) probs.push({ code: "bed", msg: `Chambre ${n} : configuration Twin/DBL non définie (écran « Étage 1 »).` });
      }
      const dirty = this.room_t.filter((r) => r.bed_dirty === 1).map((r) => r.number).sort((a, b) => a - b);
      if (dirty.length) probs.push({ code: "bed_dirty", msg: "Configuration Twin/DBL modifiée mais pas confirmée (chambre(s) " + dirty.join(", ") + ") : allez dans « Étage 1 » et cliquez sur « Confirmer »." });
      if (rooms.length && !day.bed_checked) probs.push({ code: "bed_check", msg: "Cochez « Configurations Twin/DBL vérifiées » dans l'écran de préparation." });
      if (rooms.length && !day.excl_checked) probs.push({ code: "excl_check", msg: "Cochez « Chambres exclues vérifiées » dans l'écran de préparation." });
      for (const c of this.carry_in(date)) {
        const n = c.number;
        if (rooms.length && !rooms.some((r) => r.number === n) && excl[n] === undefined) probs.push({ code: "report_missing", msg: `Chambre ${n} reportée d'hier absente de la liste du jour : ajoutez-la, ou indiquez qu'elle est déjà faite.` });
      }
      return probs;
    }

    // ------------------------------------------------------------ historique d'équité
    history(beforeDate) {
      const latest = {};
      const rows = this.plan_t.filter((p) => p.status === "validated" && (!beforeDate || p.date < beforeDate))
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.version - b.version));
      for (const p of rows) latest[p.date] = jp(p.data);
      const hist = {};
      const get = (f) => hist[f] || (hist[f] = { extra_bal: 0.0, dep_bal: 0.0, twin_bal: 0.0, pc_count: 0, pref_floor: null, days: 0 });
      for (const d of Object.keys(latest).sort()) {
        const data = latest[d], fids = data.fdc_ids, stats = data.stats;
        const totUnits = fids.reduce((s, f) => s + stats[String(f)].units, 0);
        const mean = totUnits / fids.length;
        const N = fids.reduce((s, f) => s + stats[String(f)].rooms, 0);
        const D = fids.reduce((s, f) => s + stats[String(f)].dep, 0);
        const T = fids.reduce((s, f) => s + stats[String(f)].twin, 0);
        for (const f of fids) {
          const s = stats[String(f)], h = get(f);
          h.extra_bal = h.extra_bal * 0.9 + (s.units - mean);
          if (N) {
            h.dep_bal = h.dep_bal * 0.9 + (s.dep - s.rooms * D / N);
            h.twin_bal = h.twin_bal * 0.9 + (s.twin - s.rooms * T / N);
          }
          h.pc_count += s.pc ? 1 : 0;
          h.days += 1;
          const fl = new Map();
          for (const n of Object.keys(data.assign)) {
            if (data.assign[n] === f && E.floorOf(parseInt(n, 10)) !== 1) { const k = E.floorOf(parseInt(n, 10)); fl.set(k, (fl.get(k) || 0) + 1); }
          }
          let bestK = null, bestV = -1;
          for (const [k, v] of fl) if (v > bestV) { bestK = k; bestV = v; }
          h.pref_floor = fl.size ? bestK : null;
        }
      }
      return hist;
    }

    // ------------------------------------------------------------ scénarios de report
    reports_overview(date, pcOn, strictIn) {
      this.ensure_day(date);
      const day = this._day_row(date), s = this.settings(), excl = this.exclusions(date);
      const rooms = this.day_rooms(date).filter((r) => excl[r.number] === undefined && r.cat);
      const deps = rooms.filter((r) => r.cat === "DEP");
      const present = day.present_today, tom = day.present_tomorrow, est = day.tomorrow_rooms;
      const pc = pcOn === undefined || pcOn === null ? !!day.pc_on : pcOn;
      const strict = strictIn === undefined || strictIn === null ? !!day.strict : strictIn;
      const out = { candidates: deps.map((r) => ({ number: r.number, ls: !!r.ls, floor: r.floor })), n_today: rooms.length,
        fdc_today: present.length, fdc_tomorrow: tom.length, estimate: est };
      if (!present.length) { out.scenarios = null; out.note = "Sélectionnez les FDC présentes aujourd'hui pour comparer les scénarios."; return out; }
      if (est === null || !tom.length) { out.scenarios = null; out.note = "Renseignez le nombre de FDC et de chambres prévus demain pour comparer les scénarios (facultatif)."; return out; }
      const margin = Math.max(s.margin_min, Math.ceil(est * s.margin_pct / 100));
      const sc = E.reportScenarios(rooms.length, deps.length, present.length, pc, tom.length, est, margin, strict, s.cap);
      sc.margin = margin;
      sc.suggested_rooms = {};
      for (const r of sc.scenarios) sc.suggested_rooms[String(r.reported)] = E.suggestReports(out.candidates, r.reported);
      Object.assign(out, sc);
      out.note = "Estimation : la prévision de demain peut varier. Les scénarios incluent une marge de sécurité de " +
        `${margin} chambre(s). C'est une aide à la décision, vous gardez le dernier mot.`;
      return out;
    }

    // ------------------------------------------------------------ génération
    _plan_row(pid) { const r = this.plan_t.find((p) => p.id === pid); if (!r) throw new UserError("Répartition introuvable."); return r; }
    generate(date, reported, seed, keepLocks, planId) {
      this.ensure_day(date); this._editable(date);
      const probs = this.readiness(date);
      if (probs.length) throw new UserError("Génération impossible :\n- " + probs.map((p) => p.msg).join("\n- "));
      const day = clone(this._day_row(date)), present = day.present_today.slice();
      const fdcs = {}; for (const f of this.fdc_list()) fdcs[f.id] = f.name;
      const excl = this.exclusions(date), beds = this.beds();
      const drs = this.day_rooms(date).filter((r) => excl[r.number] === undefined);
      const by = {}; for (const r of drs) by[r.number] = r;
      let stale = [];
      if (reported === null || reported === undefined) {
        const saved = day.report_sel.map(toInt);
        reported = saved.filter((n) => by[n] && by[n].cat === "DEP");
        stale = saved.filter((n) => !reported.includes(n));
      }
      reported = [...new Set(reported.map(toInt))].sort((a, b) => a - b);
      for (const n of reported) {
        if (!by[n]) throw new UserError(`Chambre ${n} : report impossible (absente de la liste du jour).`);
        if (by[n].cat !== "DEP") throw new UserError(`Chambre ${n} : une recouche ne peut pas être reportée (client présent).`);
      }
      const toAssign = drs.filter((r) => !reported.includes(r.number)).map((r) => ({ number: r.number, cat: r.cat, ls: !!r.ls, bed: beds[r.number] }));
      const s = this.settings();
      const old = planId ? this._plan_row(planId) : this.current_proposal(date);
      let locks = {};
      if (keepLocks && old) { const l = jp(old.data).locks || {}; for (const k of Object.keys(l)) locks[parseInt(k, 10)] = l[k]; }
      const pcFdc = day.pc_on && present.includes(day.pc_fdc) ? day.pc_fdc : null;
      const fpref = {}; for (const k of Object.keys(day.floor_pref || {})) if (present.includes(Number(k))) fpref[k] = day.floor_pref[k];
      const opts = { strict: !!day.strict, pc_on: !!day.pc_on, pc_fdc: pcFdc, cap: s.cap, floor_pref: fpref };
      const res = E.allocate(toAssign, present, opts, this.history(date), locks, seed === undefined ? null : seed);
      if (stale.length) res.warnings.push("Report ignoré (plus reportable : exclue, recouche ou retirée) : " + stale.join(", "));
      const data = this._build_data(date, day, present, fdcs, drs, beds, reported, res, locks, s);
      return this._save_proposal(date, data, old);
    }
    _build_data(date, day, present, fdcs, drs, beds, reported, res, locks, s, passe) {
      const info = {}; for (const r of drs) info[r.number] = r;
      const kv = (fn) => { const o = {}; for (const n of Object.keys(info)) o[n] = fn(Number(n)); return o; };
      const assign = {}; for (const n of Object.keys(res.assign)) assign[n] = res.assign[n];
      const lk = {}; for (const n of Object.keys(locks)) lk[n] = locks[n];
      const names = {}; for (const f of present) names[String(f)] = fdcs[f] !== undefined ? fdcs[f] : String(f);
      const pas = passe || (() => { const o = {}; present.forEach((f, i) => { o[String(f)] = s.passe_mode === "sequence" ? String(i + 1) : ""; }); return o; })();
      const data = {
        date, fdc_ids: present, fdc_names: names, assign, reported, unassigned: res.unassigned, pc_fdc: res.pc_fdc,
        pc_tasks: day.pc_on ? day.pc_tasks : [], beds: kv((n) => beds[n]), cats: kv((n) => info[n].cat), ls: kv((n) => !!info[n].ls),
        locks: lk, opts: Object.assign({ strict: !!day.strict, pc_on: !!day.pc_on, cap: s.cap }, Object.keys(day.floor_pref || {}).some((k) => present.includes(Number(k))) ? { floor_pref: Object.fromEntries(Object.entries(day.floor_pref).filter(([k]) => present.includes(Number(k)))) } : {}),
        forecast: { rooms: day.tomorrow_rooms, fdc: day.present_tomorrow }, gen_warnings: res.warnings,
        excluded: this._excl_numbers(date), passe: pas,
      };
      data.stats = this._stats(data);
      return data;
    }
    _stats(data) {
      const out = {}, per = {};
      for (const n of Object.keys(data.assign)) (per[data.assign[n]] = per[data.assign[n]] || []).push(parseInt(n, 10));
      const beds = {}, cats = {};
      for (const k of Object.keys(data.beds)) beds[parseInt(k, 10)] = data.beds[k];
      for (const k of Object.keys(data.cats)) cats[parseInt(k, 10)] = data.cats[k];
      for (const f of data.fdc_ids) out[String(f)] = E.statsFor(per[f] || [], beds, cats, f === (data.pc_fdc === undefined ? null : data.pc_fdc));
      return out;
    }
    _save_proposal(date, data, old) {
      const ver = Math.max(0, ...this.plan_t.filter((p) => p.date === date).map((p) => p.version)) + 1;
      if (old && old.status === "proposal") {
        old.status = "discarded";
        try { const od = jp(old.data); if (od.todo && !data.todo) { data.todo = {}; for (const k of Object.keys(od.todo)) if (data.fdc_ids.includes(toInt(k))) data.todo[k] = od.todo[k]; } } catch (e) { /* tâches non reprises */ }
      }
      const row = { id: this.nid("plan"), date, version: ver, status: "proposal", created: now(), validated_at: null, data: js(data) };
      this.plan_t.push(row);
      this.audit("generate", `${date} v${ver}`); this.commit();
      return this.plan_view(row.id);
    }
    current_view(date) { const p = this.current_proposal(date); return p ? this.plan_view(p.id) : null; }
    plan_view(pid) {
      const row = this._plan_row(pid), data = jp(row.data);
      data.id = row.id; data.version = row.version; data.status = row.status; data.validated_at = row.validated_at;
      data.stats = this._stats(data);
      if (!data.todo) data.todo = {};
      const live = {}; for (const f of this.fdc_t) live[String(f.id)] = SL(f.lang);
      data.langs = Object.assign({}, live, data.lang || {});      // langue des feuilles : choix actuel de chaque FDC (figé à la fin de journée)
      if (row.status === "proposal") {
        const [errs, warns] = this._check(data);
        data.errors = errs; data.warnings = warns.concat(data.gen_warnings || []);
      } else { data.errors = []; data.warnings = []; }
      data.assign_by_fdc = {};
      for (const f of data.fdc_ids) data.assign_by_fdc[String(f)] = Object.keys(data.assign).filter((n) => data.assign[n] === f).map(Number).sort((a, b) => a - b);
      return data;
    }
    _check(data) {
      const drs = this.day_rooms(data.date).map((r) => ({ number: r.number, cat: r.cat, ls: r.ls }));
      return E.validatePlan(drs, this.beds(), Object.assign({}, data), new Set(this._excl_numbers(data.date)), data.opts.strict, data.opts.cap, this.settings_t.floors23_edit === "1");
    }
    _mutable_plan(pid) {
      const row = this._plan_row(pid);
      if (row.status !== "proposal") throw new UserError("Cette répartition est validée : elle ne peut plus être modifiée. Utilisez « Modifier (nouvelle version) ».");
      return [row, jp(row.data)];
    }
    _write_data(pid, data) {
      data.stats = this._stats(data);
      this._plan_row(pid).data = js(data); this.commit();
    }
    plan_move(pid, room, toFdc) {
      const [row, data] = this._mutable_plan(pid);
      room = String(toInt(room)); toFdc = toInt(toFdc);
      if (!(room in data.assign)) throw new UserError("Chambre non attribuée dans cette répartition.");
      if (!data.fdc_ids.includes(toFdc)) throw new UserError("Cette personne n'est pas présente aujourd'hui.");
      data.assign[room] = toFdc; data.locks[room] = toFdc;
      this.audit("plan_move", `${data.date} ${room} -> ${toFdc}`);
      this._write_data(pid, data); return this.plan_view(pid);
    }
    plan_move_many(pid, rooms, toFdc) {
      const [row, data] = this._mutable_plan(pid);
      toFdc = toInt(toFdc);
      if (!Array.isArray(rooms) || !rooms.length) throw new UserError("Aucune chambre choisie.");
      if (!data.fdc_ids.includes(toFdc)) throw new UserError("Cette personne n'est pas présente aujourd'hui.");
      const list = [...new Set(rooms.map((r) => String(toInt(r))))];
      for (const r of list) if (!(r in data.assign)) throw new UserError(`Chambre ${r} non attribuée dans cette répartition.`);
      for (const r of list) { data.assign[r] = toFdc; data.locks[r] = toFdc; }
      this.audit("plan_move", `${data.date} ${list.join(",")} -> ${toFdc}`);
      this._write_data(pid, data); return this.plan_view(pid);
    }
    plan_assign_unassigned(pid, room, toFdc) {
      const [row, data] = this._mutable_plan(pid);
      room = toInt(room); toFdc = toInt(toFdc);
      if (!data.unassigned.includes(room)) throw new UserError("Cette chambre n'est pas dans la liste des non attribuées.");
      if (!data.fdc_ids.includes(toFdc)) throw new UserError("Cette personne n'est pas présente aujourd'hui.");
      data.unassigned.splice(data.unassigned.indexOf(room), 1);
      data.assign[String(room)] = toFdc; data.locks[String(room)] = toFdc;
      this.audit("plan_assign", `${data.date} ${room} -> ${toFdc}`);
      this._write_data(pid, data); return this.plan_view(pid);
    }
    /* Mode Simple : les chambres que le mode strict ne peut pas attribuer sont reportées d'office
       (départs et LS uniquement ; une recouche ne se reporte jamais et reste « non attribuée »). */
    plan_auto_report(pid) {
      const [row, data] = this._mutable_plan(pid);
      const moved = (data.unassigned || []).filter((n) => data.cats[String(n)] === "DEP");
      if (!moved.length) return Object.assign(this.plan_view(pid), { auto_reported: [] });
      data.unassigned = data.unassigned.filter((n) => !moved.includes(n));
      data.reported = [...new Set(data.reported.concat(moved))].sort((a, b) => a - b);
      if (!data.unassigned.length && Array.isArray(data.gen_warnings)) {
        const cap = (data.opts && data.opts.cap) || this.settings().cap;
        data.gen_warnings = data.gen_warnings.map((w) => /^Mode strict : \d+ chambre/.test(w)
          ? `Mode strict : ${moved.length} chambre(s) reportée(s) au lendemain automatiquement (limite de ${cap} unités par personne).` : w);
      }
      this.audit("plan_auto_report", `${data.date} ${pyList(moved)} reportées (mode Simple)`);
      this._write_data(pid, data);
      return Object.assign(this.plan_view(pid), { auto_reported: moved });
    }
    plan_set_report(pid, room, reported) {
      const [row, data] = this._mutable_plan(pid);
      room = toInt(room); const key = String(room);
      if (reported) {
        if (data.cats[key] !== "DEP") throw new UserError(`Chambre ${room} : une recouche ne peut pas être reportée (client présent).`);
        if (data.reported.includes(room)) return this.plan_view(pid);
        if (!(key in data.assign) && !data.unassigned.includes(room)) throw new UserError("Chambre introuvable dans la répartition.");
        delete data.assign[key]; delete data.locks[key];
        if (data.unassigned.includes(room)) data.unassigned.splice(data.unassigned.indexOf(room), 1);
        data.reported = data.reported.concat([room]).sort((a, b) => a - b);
        this.audit("plan_report", `${data.date} ${room} reportée`);
      } else {
        if (!data.reported.includes(room)) throw new UserError("Cette chambre n'est pas reportée.");
        data.reported.splice(data.reported.indexOf(room), 1);
        data.unassigned = data.unassigned.concat([room]).sort((a, b) => a - b);
        this.audit("plan_unreport", `${data.date} ${room} rapatriée (à attribuer)`);
      }
      this._write_data(pid, data); return this.plan_view(pid);
    }
    plan_set_pc(pid, fdc) {
      const [row, data] = this._mutable_plan(pid);
      if (!data.opts.pc_on) throw new UserError("Le PC n'est pas activé pour cette journée.");
      fdc = toInt(fdc);
      if (!data.fdc_ids.includes(fdc)) throw new UserError("Cette personne n'est pas présente aujourd'hui.");
      data.pc_fdc = fdc;
      this.audit("plan_pc", `${data.date} -> ${fdc}`);
      this._write_data(pid, data); return this.plan_view(pid);
    }
    plan_set_passe(pid, passe) {
      const [row, data] = this._mutable_plan(pid);
      const o = {};
      for (const k of Object.keys(passe)) if (data.fdc_ids.includes(toInt(k))) o[String(k)] = String(passe[k]).slice(0, 12);
      data.passe = o;
      this._write_data(pid, data); return this.plan_view(pid);
    }
    plan_set_todo(pid, todo) {          // texte libre « tâches à effectuer » imprimé sur la feuille : purement indicatif, modifiable même après validation
      const row = this._plan_row(pid);
      if (row.status !== "proposal" && row.status !== "validated") throw new UserError("Cette version n'est plus d'actualité.");
      const day = this._day_row(row.date);
      if (day && day.finished_at) throw new UserError("Cette journée est terminée et archivée : les feuilles ne peuvent plus être modifiées.");
      const data = jp(row.data), o = {};
      for (const k of Object.keys(todo || {})) {
        if (!data.fdc_ids.includes(toInt(k))) continue;
        const lines = String(todo[k]).replace(/\r/g, "").split("\n").map((l) => l.trim().slice(0, 140)).filter((l) => l).slice(0, 12);
        if (lines.length) o[String(k)] = lines.join("\n");
      }
      data.todo = o;
      this._write_data(pid, data); return this.plan_view(pid);
    }
    plan_rebalance(pid, keepManual, seed) {
      const [row, data] = this._mutable_plan(pid);
      const date = data.date, beds = this.beds();
      const exSet = new Set(this._excl_numbers(date));
      const drs = this.day_rooms(date).filter((r) => !exSet.has(r.number));
      const reported = new Set(data.reported);
      const toAssign = drs.filter((r) => !reported.has(r.number)).map((r) => ({ number: r.number, cat: r.cat, ls: !!r.ls, bed: beds[r.number] }));
      const locks = {};
      if (keepManual) for (const k of Object.keys(data.locks)) locks[parseInt(k, 10)] = data.locks[k];
      const opts = { strict: data.opts.strict, pc_on: data.opts.pc_on, pc_fdc: data.pc_fdc === undefined ? null : data.pc_fdc, cap: data.opts.cap, floor_pref: data.opts.floor_pref || {} };
      const res = E.allocate(toAssign, data.fdc_ids, opts, this.history(date), locks, seed === undefined ? null : seed);
      data.assign = {}; for (const n of Object.keys(res.assign)) data.assign[n] = res.assign[n];
      data.unassigned = res.unassigned; data.pc_fdc = res.pc_fdc; data.gen_warnings = res.warnings;
      data.locks = {}; for (const n of Object.keys(locks)) if (n in data.assign) data.locks[n] = locks[n];
      const kv = (fn) => { const o = {}; for (const r of drs) o[String(r.number)] = fn(r); return o; };
      data.beds = kv((r) => beds[r.number]); data.cats = kv((r) => r.cat); data.ls = kv((r) => !!r.ls);
      data.excluded = this._excl_numbers(date);
      const inDay = new Set(drs.map((r) => r.number));
      data.reported = data.reported.filter((n) => inDay.has(n)).sort((a, b) => a - b);
      this.audit("plan_rebalance", `${date} keep_manual=${keepManual ? "True" : "False"}`);
      this._write_data(pid, data); return this.plan_view(pid);
    }
    plan_validate(pid) {
      const [row, data] = this._mutable_plan(pid);
      const [errs] = this._check(data);
      if (errs.length) throw new UserError("Validation impossible :\n- " + errs.join("\n- "));
      const date = data.date;
      for (const old of this.plan_t.filter((p) => p.date === date && p.status === "validated")) {
        old.status = "superseded";
        for (const c of this.carry_t) if (c.plan_id === old.id) c.void = 1;
      }
      row.status = "validated"; row.validated_at = now();
      for (const n of data.reported) this.carry_t.push({ id: this.nid("carry"), plan_id: pid, from_date: date, number: n, cat: data.cats[String(n)],
        ls: data.ls[String(n)] ? 1 : 0, bed: data.beds[String(n)], consumed_by: null, void: 0 });
      for (const c of this.carry_t) if (c.consumed_by === null && c.void === 0 && c.from_date < date && c.plan_id !== pid) c.consumed_by = date;
      this.audit("validate", `${date} v${row.version}`);
      this.commit();
      this.backup("validation");
      return this.plan_view(pid);
    }
    plan_new_version(date) {
      this._editable_or_validated(date);
      const v = this.latest_validated(date);
      if (!v) throw new UserError("Aucune version validée pour cette date.");
      if (this.current_proposal(date)) throw new UserError("Une proposition est déjà en cours pour cette date.");
      const data = jp(v.data);
      data.locks = Object.assign({}, data.assign);
      data.gen_warnings = [];
      return this._save_proposal(date, data, null);
    }
    plan_discard(pid) {
      const [row, data] = this._mutable_plan(pid);
      row.status = "discarded";
      this.audit("plan_discard", `${data.date} v${row.version}`); this.commit();
    }

    // ------------------------------------------------------------ choix de report (Préparation)
    set_reports(date, rooms, done) {
      this.ensure_day(date); this._editable(date);
      const excl = this.exclusions(date);
      const cands = new Set(this.day_rooms(date).filter((r) => r.cat === "DEP" && excl[r.number] === undefined).map((r) => r.number));
      rooms = [...new Set(rooms.map(toInt))].sort((a, b) => a - b);
      const bad = rooms.filter((n) => !cands.has(n));
      if (bad.length) throw new UserError("Seuls les départs et les LS peuvent être reportés. Impossible pour : " + bad.join(", "));
      const d = this._day_row(date); d.report_sel = rooms; d.report_done = done ? 1 : 0; d.updated = now();
      this.audit("reports", `${date} ${pyList(rooms)} done=${done ? 1 : 0}`); this.commit();
      return { report_sel: rooms, report_done: !!done };
    }

    // ------------------------------------------------------------ feuilles ouvertes, terminer, archives
    mark_sheets(date) { const d = this._day_row(date); if (d) d.sheets_at = now(); this.commit(); }
    _editable_or_validated(date) {
      const d = this._day_row(date);
      if (d && d.finished_at) throw new UserError("Cette journée est terminée et archivée. Rouvrez-la pour créer une nouvelle version.");
    }
    snapshot(date) {
      const day = clone(this._day_row(date)), v = this.latest_validated(date);
      const names = {}; for (const f of this.fdc_list()) names[String(f.id)] = f.name;
      const s = this.settings(), b1 = {};
      for (const r of this.rooms()) if (r.floor === 1) b1[String(r.number)] = r.bed;
      return { date, saved_at: now(), app_version: E.VERSION, day, fdc_names: names, day_rooms: this.day_rooms(date),
        exclusions: this._excl_numbers(date), beds_floor1: b1,
        rules: { cap: s.cap, margin_pct: s.margin_pct, margin_min: s.margin_min, pc_units: s.pc_units }, plan: v ? this.plan_view(v.id) : null };
    }
    finish_day(date, keepTeam, keepExcl) {
      this.ensure_day(date);
      const d = this._day_row(date);
      if (d.finished_at) throw new UserError("Cette journée est déjà terminée.");
      if (this.current_proposal(date)) throw new UserError("Une nouvelle version est en cours : validez-la ou abandonnez-la avant de terminer.");
      const v = this.latest_validated(date);
      if (!v) throw new UserError("Validez d'abord la répartition avant de terminer la journée.");
      const snap = this.snapshot(date); snap.sheets_opened = !!d.sheets_at;
      const arch = { id: this.nid("archive"), date, created: now(), plan_id: v.id, label: `Journée du ${date}`, data: js(snap) };
      this.archive_t.push(arch);
      d.finished_at = now(); d.updated = now();
      { const vr = this._plan_row(v.id), vd = jp(vr.data), lg = {}; for (const f of this.fdc_t) lg[String(f.id)] = SL(f.lang); vd.lang = lg; vr.data = js(vd); }
      const nxt = Core.addDays(date, 1);
      const pres = keepTeam ? d.present_tomorrow.slice() : [];
      const exc = keepExcl ? this._excl_numbers(date) : [];
      const created = this.ensure_day(nxt, pres, exc);
      this.audit("finish", `${date} archive#${arch.id} -> ${nxt}`);
      this.commit();
      this.backup("terminer");
      return { archive_id: arch.id, next_date: nxt, next_created: created, carried_rooms: this.carry_in(nxt).map((c) => c.number) };
    }
    reopen_day(date) {
      const d = this._day_row(date);
      if (!d || !d.finished_at) throw new UserError("Cette journée n'est pas terminée.");
      d.finished_at = null; d.updated = now();
      { const v = this.latest_validated(date); if (v) { const vr = this._plan_row(v.id), vd = jp(vr.data); delete vd.lang; vr.data = js(vd); } }
      this.audit("reopen", date); this.commit();
    }
    archives() {
      return this.archive_t.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id)).map((r) => {
        const d = jp(r.data), plan = d.plan || {};
        return { id: r.id, date: r.date, created: r.created, plan_id: r.plan_id, fdc: d.day.present_today.length,
          rooms: d.day_rooms.length - d.exclusions.length, reported: (plan.reported || []).length, pc: !!plan.pc_fdc, sheets_opened: d.sheets_opened || false };
      });
    }
    archive(aid) {
      const r = this.archive_t.find((a) => a.id === aid);
      if (!r) throw new UserError("Archive introuvable.");
      const d = jp(r.data); d.archive_id = r.id; return d;
    }

    // ------------------------------------------------------------ réinitialisation (avec confirmation écrite)
    reset(scope, confirmText, deleteBackups) {
      if (String(confirmText || "").trim().toUpperCase() !== "SUPPRIMER") throw new UserError("Confirmation incorrecte : tapez exactement SUPPRIMER pour continuer.");
      if (scope !== "days" && scope !== "all") throw new UserError("Type de suppression inconnu.");
      let saved = null;
      if (deleteBackups) { for (const k of [...this.bk.keys()]) this._bk_remove(k); }
      else saved = this.backup("avantsuppression");
      const tabs = ["day", "day_room", "exclusion", "day_file", "plan", "carry", "archive"];
      if (scope === "all") { tabs.push("fdc", "room", "audit"); this.settings_t = {}; }
      for (const t of tabs) this[t + "_t"] = [];
      this._seed();
      this.audit("reset", `${scope} backups_supprimees=${deleteBackups ? 1 : 0}`);
      this.commit();
      return { ok: true, scope, safety_backup: saved };
    }

    // ------------------------------------------------------------ historique
    days() {
      return this.day_t.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).map((d) => {
        const v = this.latest_validated(d.date), p = this.current_proposal(d.date);
        return { date: d.date, rooms: this.day_room_t.filter((r) => r.date === d.date).length, validated: !!v, validated_at: v ? v.validated_at : null,
          version: v ? v.version : null, proposal: !!p, plan_id: v ? v.id : (p ? p.id : null) };
      });
    }
    plan_versions(date) {
      return this.plan_t.filter((p) => p.date === date).sort((a, b) => b.version - a.version)
        .map((r) => ({ id: r.id, version: r.version, status: r.status, created: r.created, validated_at: r.validated_at }));
    }
    audit_log(limit = 300) { return clone(this.audit_t.slice().sort((a, b) => b.id - a.id).slice(0, limit)); }

    // ------------------------------------------------------------ sauvegardes (stockées dans IndexedDB par store.js)
    _bk_remove(name) { const e = this.bk.get(name); if (e) { this.bk.delete(name); this.bkRemoved = (this.bkRemoved || new Set()).add(name); } }
    backup(reason = "manuelle") {
      const slug = reason.toLowerCase().replace(/[^a-z0-9]+/g, "") || "auto";
      let base = `fdc_${stamp()}_${slug}`, name = base + ".db", i = 1;
      while (this.bk.has(name)) name = `${base}_${i++}.db`;
      const data = this.dump();
      this.bk.set(name, { size: data.length, mtime: now(), data, fresh: true });
      if (reason !== "manuelle") {
        const keep = this.settings().keep_backups;
        const autos = [...this.bk.keys()].filter((f) => !["manuelle", "avantrestauration", "avantsuppression"].some((k) => f.includes(k))).sort();
        for (const f of autos.slice(0, Math.max(0, autos.length - keep))) this._bk_remove(f);
      }
      return name;
    }
    backups() {
      return [...this.bk.keys()].sort().reverse().map((f) => ({ name: f, size: this.bk.get(f).size, mtime: this.bk.get(f).mtime }));
    }
    restore_from_text(text, label) {
      let o;
      try { o = jp(text); } catch (e) { throw new UserError("Cette sauvegarde est illisible ou invalide."); }
      if (!o || !Array.isArray(o.plan) || !Array.isArray(o.room) || !Array.isArray(o.day)) throw new UserError("Cette sauvegarde est illisible ou invalide.");
      const safe = this.backup("avantrestauration");
      this.commit();
      this.load(text);
      this._seed();
      this.audit("restore", `${label} (état précédent sauvegardé : ${safe})`);
      this.commit();
      return { restored: label, previous_saved_as: safe };
    }
    restore(name) {
      if (name.includes("/") || name.includes("\\") || !name.endsWith(".db")) throw new UserError("Nom de sauvegarde invalide.");
      const e = this.bk.get(name);
      if (!e) throw new UserError("Sauvegarde introuvable.");
      if (e.data === null || e.data === undefined) throw new UserError("Cette sauvegarde est illisible ou invalide.");
      const bkKeep = this.bk;     // les sauvegardes ne font pas partie des tables : elles sont conservées
      const r = this.restore_from_text(e.data, name);
      this.bk = bkKeep;
      return r;
    }
    export_all() { return js({ app: "gestion-fdc", platform: "mobile", version: E.VERSION, exported_at: now(), db: jp(this.dump()) }); }
    import_export(text) {
      let o;
      try { o = jp(text); } catch (e) { throw new UserError("Ce fichier n'est pas une sauvegarde Gestion FDC."); }
      if (!o || o.app !== "gestion-fdc" || !o.db) throw new UserError("Ce fichier n'est pas une sauvegarde Gestion FDC.");
      return this.restore_from_text(js(o.db), "fichier importé");
    }
  }

  const api = { Core, UserError, ValueError, now, toInt, DEFAULT_PC_TASKS };
  root.FDCCore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof self !== "undefined" ? self : globalThis);

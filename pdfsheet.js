/* Feuilles de travail FDC en PDF (A4 portrait) — port de pdfsheet.py avec pdf-lib (tout se fait sur le téléphone). */
(function (root) {
  "use strict";
  const PL = root.PDFLib || (typeof require !== "undefined" ? require("/opt/npm-tools/node_modules/pdf-lib") : null);
  const mm = 72 / 25.4;
  const A4 = [595.2755905511812, 841.8897637795277];
  const hex = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  const C = { NAVY: hex("#1f3a5f"), SOFT: hex("#e8eef6"), LINE: hex("#9aa8ba"), ACCENT: hex("#c0392b"), PEACH: hex("#fde9d9"),
    WHITE: [1, 1, 1], BLACK: [0, 0, 0], GREY: hex("#5b6b80"), LIGHT: hex("#8a97a8"), ZEBRA: hex("#f6f8fb"), PCBG: hex("#fdecea") };

  const AUTO_CONTROLE = ["Odeur", "Aspirateur passé", "Lit carré", "Télé éteinte", "Info environnement / Changement des serviettes",
    "Produits d'accueil à disposition", "Poils et cheveux", "WC propres", "Position du thermostat", "Lumière éteinte"];
  const CHAUFFAGE = "Merci d'arrêter le chauffage/climatisation pendant l'aération des chambres - Penser à remettre en fonction le " +
    "chauffage/climatisation après le ménage s'il s'agit d'une recouche et s'assurer que la fenêtre est fermée - " +
    "Température de consigne été / hiver 19°";
  // Textes de la feuille, par langue (fr = langue d'origine ; en = pour les personnes qui ne lisent pas le français)
  const TASK_EN = {
    "Nettoyer l'accueil (comptoir, sol, vitres)": "Clean reception (counter, floor, windows)", "Passer l'aspirateur (hall, couloirs, escaliers)": "Vacuum (lobby, corridors, stairs)",
    "Toilettes du bas (réception)": "Downstairs toilets (reception)", "Salle du petit-déjeuner : nettoyer et remettre en ordre": "Breakfast room: clean and tidy up",
    "Ascenseurs : nettoyer miroirs, sol et boutons": "Lifts: clean mirrors, floor and buttons", "Essuyer les surfaces et le mobilier du hall": "Wipe surfaces and furniture in the lobby",
    "Vitres et portes d'entrée": "Windows and entrance doors", "Poubelles intérieures": "Indoor bins", "Poubelles côté parking": "Bins on the car park side" };
  const TASK_IT = {
    "Nettoyer l'accueil (comptoir, sol, vitres)": "Pulire la reception (bancone, pavimento, vetri)", "Passer l'aspirateur (hall, couloirs, escaliers)": "Passare l'aspirapolvere (hall, corridoi, scale)",
    "Toilettes du bas (réception)": "Toilette al piano terra (reception)", "Salle du petit-déjeuner : nettoyer et remettre en ordre": "Sala colazioni: pulire e rimettere in ordine",
    "Ascenseurs : nettoyer miroirs, sol et boutons": "Ascensori: pulire specchi, pavimento e pulsanti", "Essuyer les surfaces et le mobilier du hall": "Spolverare superfici e arredi del hall",
    "Vitres et portes d'entrée": "Vetri e porte d'ingresso", "Poubelles intérieures": "Cestini interni", "Poubelles côté parking": "Cestini lato parcheggio" };
  const TXT = {
    fr: { title: "FEUILLE DE TRAVAIL · FEMMES DE CHAMBRE", date: "DATE", passe: "PASSE n°", taken: "PASSE PRIS · NOM + SIGNATURE FEMME DE CHAMBRE",
      stats: ["Chambres", "Départs", "Recouches", "Twin", "DBL"], pc: "+ PC", todo: "À FAIRE", rooms: "CHAMBRES À NETTOYER",
      cols: ["N°", "LIT", "DEP", "REC", "ACTIONS", "COCHER", "REFUS / NPD"], found: "OBJETS TROUVÉS", tech: "PROBLÈME TECHNIQUE", no: "n° :",
      pcTitle: "PC À EFFECTUER", pcNone: "(tâches PC non précisées)", heat: CHAUFFAGE, self: "AUTO-CONTRÔLE À RÉALISER", checks: AUTO_CONTROLE,
      comment: "Commentaire :", returned: "PASSE RENDU · NOM + SIGNATURE GOUVERNANTE :", gen: "Généré le", foot: "Passer chaque chambre à l'auto-contrôle avant de la rendre" },
    en: { title: "WORK SHEET · HOUSEKEEPING", date: "DATE", passe: "ROUND n°", taken: "ROUND TAKEN · HOUSEKEEPER NAME + SIGNATURE",
      stats: ["Rooms", "Departures", "Stayovers", "Twin", "DBL"], pc: "+ PC", todo: "TO DO", rooms: "ROOMS TO CLEAN",
      cols: ["ROOM", "BED", "DEP", "STAY", "ACTIONS", "DONE", "REFUSED / DND"], found: "LOST & FOUND ITEMS", tech: "TECHNICAL ISSUE", no: "room :",
      pcTitle: "PC TO DO", pcNone: "(PC tasks not specified)",
      heat: "Please switch off the heating/air-conditioning while airing the rooms - Remember to switch the heating/air-conditioning back on after cleaning if it is a stayover, and make sure the window is closed - Set temperature summer / winter 19°C",
      self: "SELF-CHECK TO COMPLETE", checks: ["Smell", "Vacuumed", "Bed neatly made", "TV off", "Environment info / Towel change", "Welcome products in place", "Hair removed", "Toilets clean", "Thermostat position", "Light off"],
      comment: "Comment :", returned: "ROUND RETURNED · HEAD HOUSEKEEPER NAME + SIGNATURE :", gen: "Generated on", foot: "Run the self-check on every room before handing it back" },
    it: { title: "FOGLIO DI LAVORO · CAMERIERE AI PIANI", date: "DATA", passe: "GIRO n°", taken: "GIRO PRESO · NOME + FIRMA CAMERIERA",
      stats: ["Camere", "Partenze", "Fermate", "Twin", "DBL"], pc: "+ PC", todo: "DA FARE", rooms: "CAMERE DA PULIRE",
      cols: ["N°", "LETTO", "DEP", "REC", "AZIONI", "SPUNTA", "RIFIUTO / DND"], found: "OGGETTI SMARRITI", tech: "PROBLEMA TECNICO", no: "n° :",
      pcTitle: "PC DA SVOLGERE", pcNone: "(compiti PC non precisati)",
      heat: "Si prega di spegnere il riscaldamento/condizionatore durante l'aerazione delle camere - Ricordarsi di riaccenderli dopo le pulizie se si tratta di una fermata e assicurarsi che la finestra sia chiusa - Temperatura impostata estate / inverno 19°",
      self: "AUTOCONTROLLO DA ESEGUIRE", checks: ["Odore", "Aspirapolvere passato", "Letto in ordine", "TV spenta", "Info ambiente / Cambio asciugamani", "Prodotti di cortesia presenti", "Peli e capelli", "WC puliti", "Posizione del termostato", "Luce spenta"],
      comment: "Commento :", returned: "GIRO CONSEGNATO · NOME + FIRMA GOVERNANTE :", gen: "Generato il", foot: "Eseguire l'autocontrollo di ogni camera prima di riconsegnarla" },
  };

  function frDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
  }

  class Canvas {                      // petit équivalent du canvas reportlab (origine en bas à gauche)
    constructor(doc, fonts) { this.doc = doc; this.fonts = fonts; this.page = null; this.fill = C.BLACK; this.stroke = C.BLACK; this.lw = 1;
      this.sets = { reg: new Set(fonts.reg.getCharacterSet()), bold: new Set(fonts.bold.getCharacterSet()) }; }
    newPage() { this.page = this.doc.addPage(A4); this.fill = C.BLACK; this.stroke = C.BLACK; this.lw = 1; }
    setFillColor(c) { this.fill = c; } setStrokeColor(c) { this.stroke = c; } setLineWidth(w) { this.lw = w; }
    _rgb(c) { return PL.rgb(c[0], c[1], c[2]); }
    rect(x, y, w, h, fill, stroke) {
      const o = { x, y, width: w, height: h, borderWidth: stroke ? this.lw : 0 };
      if (fill) o.color = this._rgb(this.fill);
      if (stroke) o.borderColor = this._rgb(this.stroke);
      if (!fill && !stroke) return;
      this.page.drawRectangle(o);
    }
    roundRect(x, y, w, h, r, fill, stroke) {
      if (!fill && !stroke) return;
      const p = `M ${r},0 L ${w - r},0 A ${r},${r} 0 0 1 ${w},${r} L ${w},${h - r} A ${r},${r} 0 0 1 ${w - r},${h} L ${r},${h} A ${r},${r} 0 0 1 0,${h - r} L 0,${r} A ${r},${r} 0 0 1 ${r},0 Z`;
      const o = { x, y: y + h, borderWidth: stroke ? this.lw : 0 };
      if (fill) o.color = this._rgb(this.fill);
      if (stroke) o.borderColor = this._rgb(this.stroke);
      this.page.drawSvgPath(p, o);
    }
    line(x1, y1, x2, y2) {
      this.page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: this.lw, color: this._rgb(this.stroke) });
    }
    safe(s, bold) {                    // caractères hors police standard -> « ? » (comme un PDF classique sans police spéciale)
      const set = bold ? this.sets.bold : this.sets.reg;
      let out = "";
      const alt = { "ł": "l", "Ł": "L", "đ": "d", "Đ": "D", "ø": "o", "Ø": "O", "ı": "i", "ħ": "h", "Ħ": "H", "’": "'", "‘": "'", "“": '"', "”": '"', "…": "...", "\u00a0": " " };
      for (const ch of String(s)) {
        if (set.has(ch.codePointAt(0))) { out += ch; continue; }
        // lettre accentuée absente de la police (ex. noms polonais : ą ć ę ń ś ź ż) -> lettre de base ; sinon « ? »
        const base = alt[ch] || ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        out += base && [...base].every((b) => set.has(b.codePointAt(0))) ? base : "?";
      }
      return out;
    }
    font(bold) { return bold ? this.fonts.bold : this.fonts.reg; }
    width(s, size, bold) { return this.font(bold).widthOfTextAtSize(this.safe(s, bold), size); }
    text(x, y, s, size, bold, color, align) {
      s = this.safe(s, bold);
      const w = this.font(bold).widthOfTextAtSize(s, size);
      const px = align === "c" ? x - w / 2 : align === "r" ? x - w : x;
      this.page.drawText(s, { x: px, y, size, font: this.font(bold), color: this._rgb(color) });
    }
  }

  function simpleSplit(c, text, size, bold, maxW) {            // _simpleSplit de reportlab
    const out = [];
    const sw = (t) => c.width(t, size, bold);
    for (const l of String(text).split("\n")) {
      const ws = sw(" ");
      let O = [], w = -ws;
      for (const t of l.split(/\s+/).filter((x) => x)) {
        const lt = sw(t);
        if (w + ws + lt <= maxW || O.length === 0) { O.push(t); w = w + ws + lt; }
        else { out.push(O.join(" ")); O = [t]; w = lt; }
      }
      if (O.length) out.push(O.join(" "));
    }
    return out;
  }
  function T(c, x, y, s, size = 9, bold = false, color = C.BLACK, align = "l") { c.text(x, y, s, size, bold, color, align); }
  function wrapped(c, x, y, w, s, size = 7, bold = false, color = C.BLACK, lead = null, align = "c") {
    lead = lead || size + 1.2;
    const lines = simpleSplit(c, s, size, bold, w);
    lines.forEach((ln, i) => T(c, x, y - i * lead, ln, size, bold, color, align));
    return lines.length;
  }

  function drawSheet(c, sh, hotel, generated) {
    const [W, H] = A4;
    const L = TXT[sh.lang === "en" || sh.lang === "it" ? sh.lang : "fr"];
    const M = 10 * mm, x0 = M, x1 = W - M;
    let y = H - M;
    c.setFillColor(C.NAVY); c.rect(x0, y - 11 * mm, x1 - x0, 11 * mm, 1, 0);
    T(c, x0 + 4 * mm, y - 7.3 * mm, L.title, 13, true, C.WHITE);
    { let hs = hotel; while (hs.length > 4 && c.width(hs, 9, false) > 70 * mm) hs = hs.slice(0, -2); if (hs !== hotel) hs = hs.trimEnd() + "…";
      T(c, x1 - 4 * mm, y - 7.3 * mm, hs, 9, false, C.WHITE, "r"); }
    y -= 11 * mm;
    let h = 14 * mm;
    const cols = [[x0, 38 * mm, L.date, frDate(sh.date), 12], [x0 + 38 * mm, 28 * mm, L.passe, sh.passe || "", 12],
      [x0 + 66 * mm, (x1 - x0) - 66 * mm, L.taken, sh.title, 15]];
    for (const [cx, cw, lab, val, fs] of cols) {
      c.setStrokeColor(C.LINE); c.setFillColor(C.SOFT);
      c.rect(cx, y - h, cw, h, 0, 1);
      c.rect(cx, y - 4.6 * mm, cw, 4.6 * mm, 1, 1);
      T(c, cx + 2 * mm, y - 3.3 * mm, lab, 6.5, true, C.NAVY);
      T(c, cx + 3 * mm, y - 10.6 * mm, val, fs, true, C.BLACK);
    }
    y -= h;
    const st = sh.stats;
    y -= 2.5 * mm;
    const parts = [[L.stats[0], st.rooms], [L.stats[1], st.dep], [L.stats[2], st.rec], [L.stats[3], st.twin], [L.stats[4], st.dbl]];
    const bw = (x1 - x0) / (parts.length + (sh.pc ? 1 : 0));
    parts.forEach(([lab, v], i) => {
      const bx = x0 + i * bw;
      c.setFillColor(C.SOFT); c.setStrokeColor(C.LINE);
      c.roundRect(bx + 0.6 * mm, y - 9.5 * mm, bw - 1.2 * mm, 9.5 * mm, 1.5 * mm, 1, 1);
      T(c, bx + bw / 2, y - 6.2 * mm, String(v), 13, true, C.NAVY, "c");
      T(c, bx + bw / 2, y - 8.7 * mm, lab.toUpperCase(), 5.5, true, C.GREY, "c");
    });
    if (sh.pc) {
      const bx = x0 + parts.length * bw;
      c.setFillColor(C.ACCENT);
      c.roundRect(bx + 0.6 * mm, y - 9.5 * mm, bw - 1.2 * mm, 9.5 * mm, 1.5 * mm, 1, 0);
      T(c, bx + bw / 2, y - 6.2 * mm, L.pc, 13, true, C.WHITE, "c");
      T(c, bx + bw / 2, y - 8.7 * mm, L.todo, 5.5, true, C.WHITE, "c");
    }
    y -= 9.5 * mm;
    y -= 3 * mm;
    const leftW = 124 * mm, gap = 3 * mm, rx = x0 + leftW + gap, rw = x1 - rx, top = y;
    const rooms = sh.rooms;
    let pcH = 0;
    if (sh.pc) { const tasks = sh.pc_tasks || []; pcH = (7 + 5.2 * Math.max(1, tasks.length > 4 ? Math.ceil(tasks.length / 2) : tasks.length)) * mm; }
    const autoH = 53 * mm, noteH = 9 * mm;
    const avail = top - (M + 6 * mm) - autoH - noteH - pcH - 5 * mm;
    const nRows = Math.max(18, rooms.length);
    const headH = 8 * mm;
    let rh = Math.min(7.6 * mm, (avail - headH - 6 * mm) / nRows);
    rh = Math.max(rh, 4.0 * mm);
    // ordre : COCHER · N° · LIT · DEP · REC · ACTIONS · REFUS / NPD (la case à cocher est au début de la ligne)
    const cw = [18 * mm, 17 * mm, 12 * mm, 12 * mm, 12 * mm, 26 * mm, leftW - (18 + 17 + 12 * 3 + 26) * mm];
    const labels = [L.cols[5], L.cols[0], L.cols[1], L.cols[2], L.cols[3], L.cols[4], L.cols[6]];
    c.setFillColor(C.NAVY); c.rect(x0, y - 6 * mm, leftW, 6 * mm, 1, 0);
    T(c, x0 + leftW / 2, y - 4.2 * mm, L.rooms, 8.5, true, C.WHITE, "c");
    y -= 6 * mm;
    c.setFillColor(C.PEACH); c.rect(x0, y - headH + 2.5 * mm, leftW, headH - 2.5 * mm, 1, 0);
    let xx = x0;
    cw.forEach((w, i) => { T(c, xx + w / 2, y - 3.4 * mm, labels[i], 7, true, C.NAVY, "c"); xx += w; });
    y -= headH - 2.5 * mm;
    const tableTop = y;
    for (let i = 0; i < nRows; i++) {
      const ry = y - (i + 1) * rh;
      xx = x0;
      if (i % 2 === 1) { c.setFillColor(C.ZEBRA); c.rect(x0, ry, leftW, rh, 1, 0); }
      for (const w of cw) { c.setStrokeColor(C.LINE); c.setLineWidth(0.4); c.rect(xx, ry, w, rh, 0, 1); xx += w; }
      if (i < rooms.length) {
        const r = rooms[i];
        const fs = rh > 6 * mm ? 11 : 9;
        T(c, x0 + cw[0] + cw[1] / 2, ry + rh / 2 - fs * 0.17, String(r.number), fs, true, C.BLACK, "c");
        const lit = r.bed === "TWIN" ? "TWIN" : "DBL";
        T(c, x0 + cw[0] + cw[1] + cw[2] / 2, ry + rh / 2 - 1, lit, 6.5, r.bed === "TWIN", r.bed === "TWIN" ? C.ACCENT : C.GREY, "c");
        const markX = x0 + cw[0] + cw[1] + cw[2] + (r.cat === "DEP" ? cw[3] / 2 : cw[3] + cw[4] / 2);
        T(c, markX, ry + rh / 2 - 2, "x", 11, true, C.NAVY, "c");
        const bx = x0 + cw[0] / 2;
        const s = Math.min(4.2 * mm, rh - 1.6 * mm);
        c.setStrokeColor(C.BLACK); c.setLineWidth(0.6);
        c.rect(bx - s / 2, ry + (rh - s) / 2, s, s, 0, 1);
      }
    }
    y = tableTop - nRows * rh;
    const leftBottom = y;
    const box = (title, ytop, hbox) => {
      c.setFillColor(C.NAVY); c.rect(rx, ytop - 6 * mm, rw, 6 * mm, 1, 0);
      T(c, rx + rw / 2, ytop - 4.2 * mm, title, 8, true, C.WHITE, "c");
      c.setStrokeColor(C.LINE); c.setLineWidth(0.4);
      c.rect(rx, ytop - hbox, rw, hbox - 6 * mm, 0, 1);
      const lines = 4, step = (hbox - 6 * mm) / lines;
      for (let i = 0; i < lines; i++) {
        const ly = ytop - 6 * mm - (i + 1) * step;
        c.line(rx, ly, rx + rw, ly);
        T(c, rx + 2 * mm, ly + step / 2 - 1.2, L.no, 7, false, C.GREY);
      }
    };
    const totalH = top - leftBottom, half = (totalH - 4 * mm) / 2;
    box(L.found, top, half);
    box(L.tech, top - half - 4 * mm, half);
    y = leftBottom - 3 * mm;
    if (sh.pc) {
      const tasks = sh.pc_tasks || [];
      c.setFillColor(C.PCBG); c.setStrokeColor(C.ACCENT); c.setLineWidth(1);
      c.roundRect(x0, y - pcH, x1 - x0, pcH, 1.5 * mm, 1, 1);
      T(c, x0 + 3 * mm, y - 5 * mm, L.pcTitle, 9, true, C.ACCENT);
      const list = tasks.length ? tasks.map((t) => (sh.lang === "en" && TASK_EN[t]) || (sh.lang === "it" && TASK_IT[t]) || t) : [L.pcNone];
      const two = tasks.length > 4, rowsN = two ? Math.ceil(list.length / 2) : list.length, colW = (x1 - x0) / (two ? 2 : 1);
      list.forEach((t, i) => {
        const col = two ? Math.floor(i / rowsN) : 0, row = two ? i % rowsN : i;
        const tx = x0 + col * colW, ty = y - 5 * mm - (row + 1) * 5.2 * mm + 1.2 * mm;
        if (tasks.length) { c.setStrokeColor(C.BLACK); c.setLineWidth(0.6); c.rect(tx + 4 * mm, ty - 0.4 * mm, 3.4 * mm, 3.4 * mm, 0, 1); }
        let fs = 9; const maxW = colW - 14 * mm;
        while (fs > 6.2 && c.width(t, fs, false) > maxW) fs -= 0.3;
        T(c, tx + 10 * mm, ty, t, fs, false, C.BLACK);
      });
      y -= pcH + 3 * mm;
    }
    wrapped(c, (x0 + x1) / 2, y - 3 * mm, x1 - x0, L.heat, 6.8, false, C.BLACK, 8);
    y -= noteH;
    c.setFillColor(C.NAVY); c.rect(x0, y - 5 * mm, x1 - x0, 5 * mm, 1, 0);
    T(c, (x0 + x1) / 2, y - 3.6 * mm, L.self, 8, true, C.WHITE, "c");
    y -= 5 * mm;
    const perRow = 5, aw = (x1 - x0) / perRow, hh = 9 * mm, cm = 13 * mm;
    L.checks.forEach((lab, k) => {
      const ax = x0 + (k % perRow) * aw, ay = y - Math.floor(k / perRow) * (hh + cm);
      c.setFillColor(C.PEACH); c.rect(ax, ay - hh, aw, hh, 1, 0);
      c.setStrokeColor(C.LINE); c.setLineWidth(0.4); c.rect(ax, ay - hh - cm, aw, hh + cm, 0, 1);
      const nl = simpleSplit(c, lab, 7, true, aw - 11 * mm).length;
      wrapped(c, ax + 2 * mm, ay - hh / 2 + (nl - 1) * 3.6 - 2.3, aw - 11 * mm, lab, 7, true, C.NAVY, 7.4, "l");
      const sq = 4.4 * mm;
      c.setStrokeColor(C.BLACK); c.setLineWidth(0.7); c.setFillColor(C.WHITE);
      c.rect(ax + aw - sq - 2.5 * mm, ay - hh / 2 - sq / 2, sq, sq, 1, 1);
      c.setFillColor(C.WHITE); c.setStrokeColor(C.LINE); c.setLineWidth(0.4);
      c.rect(ax + 1 * mm, ay - hh - cm + 1 * mm, aw - 2 * mm, cm - 1.6 * mm, 1, 1);
      T(c, ax + 2.2 * mm, ay - hh - 3 * mm, L.comment, 6, false, C.LIGHT);
    });
    y -= 2 * (hh + cm);
    T(c, x0, M + 6.5 * mm - 4 * mm + 4 * mm, L.returned, 7, true, C.NAVY);
    c.setStrokeColor(C.LINE); c.line(x0 + 66 * mm, M + 6.5 * mm, x1, M + 6.5 * mm);
    T(c, x0, M + 1 * mm, `${L.gen} ${generated} · Gestion FDC`, 6, false, C.LIGHT);
    T(c, x1, M + 1 * mm, L.foot, 6, false, C.LIGHT, "r");
  }

  function buildSheets(plan, fdcNames) {
    const sheets = [];
    for (const f of plan.fdc_ids) {
      const nums = plan.assign_by_fdc[String(f)];
      const rooms = nums.map((n) => ({ number: n, cat: plan.cats[String(n)], bed: plan.beds[String(n)], ls: plan.ls[String(n)] }));
      const st = plan.stats[String(f)], pc = f === plan.pc_fdc;
      const name = plan.fdc_names[String(f)] !== undefined ? plan.fdc_names[String(f)] : (fdcNames[f] !== undefined ? fdcNames[f] : String(f));
      const title = `${name} # ${st.rooms}` + (pc ? " + PC" : "");
      const lg = (plan.langs || {})[String(f)], lang = lg === "en" || lg === "it" ? lg : "fr";
      sheets.push({ fdc: f, name, title, lang, date: plan.date, passe: (plan.passe || {})[String(f)] || "", rooms, stats: st, pc, pc_tasks: pc ? (plan.pc_tasks || []) : [] });
    }
    return sheets;
  }

  async function makePdf(sheets, hotel) {
    hotel = hotel || "ibis Paris Gennevilliers";
    const doc = await PL.PDFDocument.create();
    doc.setTitle("Feuilles de travail FDC"); doc.setAuthor("Gestion FDC"); doc.setCreator("Gestion FDC"); doc.setProducer("Gestion FDC");
    const fonts = { reg: await doc.embedFont(PL.StandardFonts.Helvetica), bold: await doc.embedFont(PL.StandardFonts.HelveticaBold) };
    const c = new Canvas(doc, fonts);
    const d = new Date(), p2 = (n) => String(n).padStart(2, "0");
    const gen = `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
    for (const sh of sheets) { c.newPage(); drawSheet(c, sh, hotel, gen); }
    if (!sheets.length) c.newPage();
    return await doc.save();
  }

  const api = { buildSheets, makePdf, drawSheet, AUTO_CONTROLE, frDate };
  root.FDCPdfSheet = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof self !== "undefined" ? self : globalThis);

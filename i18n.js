/* Langue de l'application (français / English / Polski / Italiano).
   Le code de l'appli est écrit en français ; ce module traduit le texte AFFICHÉ (écrans, messages, boîtes de dialogue)
   à partir du dictionnaire i18n_data.js. Un texte absent du dictionnaire reste en français (jamais d'erreur).
   Le choix de langue est mémorisé sur le téléphone. Les feuilles PDF ont leur propre langue (par personne, FR, EN ou IT). */
(function (root) {
  "use strict";
  const LANGS = [["fr", "Français"], ["en", "English"], ["pl", "Polski"], ["it", "Italiano"]];
  const LOCALE = { fr: "fr-FR", en: "en-GB", pl: "pl-PL", it: "it-IT" };
  const IDX = { en: 1, pl: 2, it: 3 };
  const NUM = /\d+(?:[.,]\d+)?/g;
  const NUMSRC = "(\\d+(?:[.,]\\d+)?)";
  let lang = "fr";
  try { const l = localStorage.getItem("fdc-lang"); if (l && LOCALE[l]) lang = l; } catch (e) { /* mémoire du téléphone indisponible : français */ }

  // ---- dictionnaire : clés exactes (§ = nombre) et modèles avec {*}
  const exact = new Map(), patterns = [];
  function build() {
    const data = root.FDC_I18N_DATA || [];
    for (const row of data) {
      const key = row[0].replace(/\s+/g, " ").trim();
      if (key.includes("{*}")) {
        const lit = key.replace(/\{\*\}|§/g, "");
        const src = key.split(/(\{\*\}|§)/).map((p) => p === "{*}" ? "([\\s\\S]*?)" : p === "§" ? NUMSRC : p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("");
        patterns.push({ re: new RegExp("^" + src + "$"), row, w: lit.length });
      } else exact.set(key, row);
    }
    patterns.sort((a, b) => b.w - a.w);
  }
  build();

  function fill(tpl, caps) {
    let i = 0;
    return tpl.replace(/§|\{\*\}|\{(\d+)\}/g, (m, n) => { const v = n ? caps[Number(n) - 1] : caps[i++]; return v === undefined ? "" : v; });
  }
  function lookupExact(core) {
    const nums = []; const norm = core.replace(NUM, (m) => { nums.push(m); return "§"; });
    const row = exact.get(norm);
    if (row) return fill(row[IDX[lang]], nums);
    for (const p of patterns) { const m = p.re.exec(core); if (m) return fill(p.row[IDX[lang]], m.slice(1)); }
    return null;
  }
  const LEAD = /^((?:[^\p{L}\p{N}§{«"'(—…][^\p{L}\p{N}§{«"'(—…]*)|(?:[-•·]\s+))/u;
  const TRAIL = /([\s:.…!?›»]+)$/u;
  function lookup(core) {
    let r = lookupExact(core); if (r !== null) return r;
    let lead = "", rest = core;
    const m = LEAD.exec(rest); if (m) { lead = m[0]; rest = rest.slice(lead.length); if (!rest) return null; r = lookupExact(rest); if (r !== null) return lead + r; }
    const t = TRAIL.exec(rest);
    if (t && t.index > 0) { const body = rest.slice(0, t.index); r = lookupExact(body); if (r !== null) return lead + r + t[1]; }
    return null;
  }
  const cache = new Map();
  function tr(text) {                       // une phrase (espaces de début/fin conservés)
    if (lang === "fr" || !text) return text;
    const s = String(text);
    if (!/\p{L}/u.test(s)) return s;
    if (s.includes("\n")) return s.split("\n").map((l) => tr(l)).join("\n");
    const mm = /^(\s*)([\s\S]*?)(\s*)$/.exec(s), core = mm[2].replace(/\s+/g, " ");
    if (!core) return s;
    const ck = lang + "\u0000" + core; let r = cache.get(ck);
    if (r === undefined) { r = lookup(core); cache.set(ck, r); }
    return r === null ? s : mm[1] + r + mm[3];
  }
  function trMsg(text) {                    // un message possiblement sur plusieurs lignes (toasts, confirm)
    if (lang === "fr" || !text) return text;
    return String(text).split("\n").map((l) => tr(l)).join("\n");
  }

  // ---- DOM
  const SKIP = /^(SCRIPT|STYLE|TEXTAREA|INPUT|SELECT-NOTR)$/;
  const origText = new WeakMap(), wrote = new WeakMap(), origAttr = new WeakMap();
  const ATTRS = ["title", "placeholder", "aria-label", "alt"];
  let obs = null;
  function doText(n) {
    const p = n.parentElement; if (!p || SKIP.test(p.tagName) || p.closest("[data-notr]")) return;
    let o = origText.get(n);
    if (o === undefined || (wrote.has(n) && n.nodeValue !== wrote.get(n))) { o = n.nodeValue; origText.set(n, o); }   // nouveau texte écrit par l'appli
    const v = lang === "fr" ? o : tr(o);
    if (n.nodeValue !== v) n.nodeValue = v;
    wrote.set(n, v);
  }
  function doEl(e) {
    if (e.closest && e.closest("[data-notr]")) return;
    for (const a of ATTRS) {
      if (!e.hasAttribute(a)) continue;
      let m = origAttr.get(e); if (!m) { m = {}; origAttr.set(e, m); }
      const cur = e.getAttribute(a);
      if (m[a] === undefined || (m[a].w !== undefined && cur !== m[a].w)) m[a] = { o: cur };
      const v = lang === "fr" ? m[a].o : tr(m[a].o);
      if (cur !== v) e.setAttribute(a, v);
      m[a].w = v;
    }
  }
  function walk(rootNode) {
    if (!rootNode) return;
    if (rootNode.nodeType === 3) { doText(rootNode); return; }
    if (rootNode.nodeType !== 1) return;
    doEl(rootNode);
    rootNode.querySelectorAll && rootNode.querySelectorAll("[title],[placeholder],[aria-label],[alt]").forEach(doEl);
    const w = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) doText(n);
  }
  function applyAll() {
    if (typeof document === "undefined") return;
    document.documentElement.lang = lang;
    try { document.title = lang === "fr" ? "Gestion FDC" : tr("Gestion FDC"); } catch (e) { /* ignoré */ }
    walk(document.body); if (obs) obs.takeRecords();
  }
  function start() {
    if (obs || typeof MutationObserver === "undefined") return;
    obs = new MutationObserver((ms) => {
      const seen = new Set();
      for (const m of ms) {
        if (m.type === "childList") m.addedNodes.forEach((x) => seen.add(x));
        else if (m.type === "characterData") seen.add(m.target);
        else if (m.type === "attributes") seen.add(m.target);
      }
      seen.forEach((x) => walk(x)); obs.takeRecords();
    });
    obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    applyAll();
  }
  function setLang(l) {
    if (!LOCALE[l]) return;
    lang = l; cache.clear();
    try { localStorage.setItem("fdc-lang", l); } catch (e) { /* non mémorisé */ }
    applyAll();
  }
  // les boîtes de dialogue natives passent aussi par la traduction
  if (typeof window !== "undefined") {
    const c0 = window.confirm.bind(window), a0 = window.alert.bind(window);
    window.confirm = (m) => c0(trMsg(m)); window.alert = (m) => a0(trMsg(m));
  }
  const api = { LANGS, tr, trMsg, setLang, start, applyAll, get lang() { return lang; }, locale: () => LOCALE[lang], _lookup: lookup };
  root.FDCI18N = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof self !== "undefined" ? self : globalThis);

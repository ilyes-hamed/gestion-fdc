"use strict";
/* Gestion FDC : interface. Tout est local ; l'état de référence est toujours dans la base SQLite (via l'API). */
const $ = (s) => document.querySelector(s);
const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const FLOORS = {
  1: [101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 114, 115, 116, 117, 118, 119, 120, 122],
  2: [201, 202, 203, 204, 205, 206, 207, 208, 209, 210, 211, 212, 214, 215, 216, 217, 218, 219, 220, 222],
  3: [301, 302, 303, 304, 305, 306, 307, 308, 309, 310, 311, 312, 314, 315, 316, 317, 318, 319, 320, 322],
};
const VIEWS_ADV = [
  ["home", "Journée"], ["team", "Équipe"], ["import", "Import"], ["beds", "Étage 1 · Twin/DBL"], ["excl", "Chambres exclues"],
  ["prep", "Préparation"], ["result", "Répartition"], ["sheets", "Feuilles & historique"],
];
const VIEWS_SIM = [["simple", "Répartition du jour"], ["result", "Résultat"], ["sheets", "Feuilles"]];
function getMode() { try { return localStorage.getItem("fdc-mode") === "simple" ? "simple" : "adv"; } catch (e) { return "adv"; } }
let VIEWS = getMode() === "simple" ? VIEWS_SIM : VIEWS_ADV;
function applyMode() { const m = getMode(); VIEWS = m === "simple" ? VIEWS_SIM : VIEWS_ADV; document.body.classList.toggle("mode-simple", m === "simple"); }
const S = { date: localToday(), view: getMode() === "simple" ? "simple" : "home", st: null, reportSel: new Set(), reports: null, editFdc: null, selSeed: null, importInfo: null, histSel: null, bk: null, audit: null, setTab: "appearance", archives: [], arch: null, manOpen: false };

function localToday() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
function frDate(iso) { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(window.FDCI18N ? FDCI18N.locale() : "fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }); }
function floorOf(n) { return Math.floor(n / 100); }

async function api(method, path, body, raw) {
  const u = new URL(path, location.href);
  const q = Object.fromEntries(u.searchParams);
  const r = await window.FDC.call(method, u.pathname.replace(/^.*\/api\//, "/api/"), q, method === "POST" ? (body || {}) : {}, raw);
  if (r.status !== 200) throw new Error((r.body && r.body.error) || "Erreur");
  return r.body;
}
let toastT;
function toast(msg, bad) { const t = $("#toast"); t.textContent = msg; t.className = bad ? "bad" : ""; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), bad ? 9000 : 3500); }
async function run(fn, okMsg) {
  try { const r = await fn(); if (okMsg) toast(okMsg); return r; }
  catch (e) { toast(e.message, true); try { await reload(); } catch (e2) {} return null; }
}

async function reload() {
  S.st = await api("GET", "/api/state?date=" + S.date);
  S.reports = await api("GET", "/api/reports?date=" + S.date).catch(() => null);
  try { S.days = (await api("GET", "/api/days")).days; } catch (e) { /* non bloquant */ }
  try { S.archives = (await api("GET", "/api/archives")).archives; } catch (e) { /* non bloquant */ }
  if (S.view === "sheets") try {
    S.repHist = (await api("GET", "/api/audit")).log.filter((a) => a.action === "reports" && a.detail.startsWith(S.date + " "))
      .map((a) => { const m = a.detail.match(/\[(.*?)\] done=(\d)/); return m ? { ts: a.ts, rooms: m[1] ? m[1].split(",").map(Number) : [], done: m[2] === "1" } : null; }).filter(Boolean);
  } catch (e) { /* non bloquant */ }
  render();
}

/* ------------------------------------------------------------------ navigation */
function renderNav() {
  const st = S.st; if (!st) return;
  const stat = navStatus();
  const langBtns = FDCI18N.LANGS.map(([k, l]) => `<button type="button" data-act="setUiLang" data-l="${k}" class="${FDCI18N.lang === k ? "on" : ""}" title="${l}" aria-label="${l}" aria-pressed="${FDCI18N.lang === k}" data-notr>${k.toUpperCase()}</button>`).join("");
  $("#langrow").innerHTML = `<span class="lg-i" aria-hidden="true">🌐</span>${langBtns}`;
  $("#nav").innerHTML = `<div class="navlang" role="group" aria-label="Langue"><span class="lg-i" aria-hidden="true">🌐</span>${langBtns}</div>` + VIEWS.map(([k, l], i) => `<button data-act="go" data-v="${k}" class="${S.view === k ? "on" : ""}"><span class="n">${i + 1}</span>${h(l)}<span class="st">${stat[k] || ""}</span></button>`).join("") + `<button class="navnews" data-act="news"><span class="n">✨</span>Nouveautés<span class="st"><i class="ndot" ${newsUnseen() ? "" : "hidden"}></i></span></button>`;
  $("#settingsbtn").classList.toggle("on", S.view === "settings");
  { const sim = getMode() === "simple", mb = $("#modebtn"); mb.dataset.m = sim ? "adv" : "simple"; mb.classList.toggle("sim", sim); mb.querySelector(".mt").textContent = sim ? "Simple" : "Avancé"; mb.title = mb.ariaLabel = sim ? "Mode Simple : toucher pour passer en Avancé" : "Mode Avancé : toucher pour passer en Simple"; }
  $("#hotel").textContent = st.settings.hotel;
  $("#ver").innerHTML = `<span data-notr>v${h(st.settings.version)}</span> · <span>Mise à jour ${FDC_NEWS[0].n}</span> · <span>Données sur cet appareil</span>`;
  newsDot();
  $("#datefr").textContent = frDate(S.date);
}
function navStatus() {
  const st = S.st, d = st.day, r = {};
  r.simple = st.plan || st.validated_plan ? "✓" : "";
  r.team = d.present_today.length ? "✓" : "";
  r.import = st.day_rooms.length ? "✓" : "";
  r.beds = st.rooms.some((x) => (x.floor === 1 || st.settings.floors23_edit) && (x.bed == null || !x.bed_confirmed || x.bed_dirty)) ? "!" : "✓";
  r.excl = Object.keys(st.exclusions).length ? String(Object.keys(st.exclusions).length) : "";
  r.result = st.validated_plan && !st.plan ? "✓" : st.plan ? "…" : "";
  return r;
}
function go(v, fromPop) { if (!fromPop && S.view !== v) { try { history.pushState({ v }, ""); } catch (e) { /* ignoré */ } } S.view = v; render(); document.getElementById("main").scrollTop = 0; }
window.addEventListener("popstate", (e) => {
  if (window.FDCViewer && window.FDCViewer.isOpen()) { window.FDCViewer.close(true); try { history.pushState({ v: S.view }, ""); } catch (e2) { /* ignoré */ } return; }
  const v = (e.state && e.state.v) || "home";
  document.body.classList.remove("navopen");
  if (S.st) go(v, true);
});

function render() {
  const st = S.st; if (!st) return;
  renderNav();
  const m = $("#main"), top = m.scrollTop;
  m.classList.remove("vin"); if (S.lastView !== S.view) { void m.offsetWidth; m.classList.add("vin"); S.lastView = S.view; }
  const fn = { home: vHome, team: vTeam, import: vImport, beds: vBeds, excl: vExcl, prep: vPrep, result: vResult, sheets: vSheets, settings: vSettings, archive: vArchive, simple: vSimple, help: vHelp }[S.view] || vHome;
  const fin = st.day.finished_at;
  const banner = S.view === "settings" || S.view === "archive" || st.editable ? "" : fin
    ? `<div class="msg info">✔ <b>Journée terminée et archivée</b> (${h(String(fin).replace("T", " "))}). Elle est protégée. <button class="btn sm" data-act="reopen">Rouvrir cette journée</button></div>`
    : `<div class="msg ok">🔒 <b>Journée validée.</b> Elle est protégée : rien ne la modifie. Pour la corriger, créez une nouvelle version depuis l'écran « Répartition ».</div>`;
  const back = getMode() === "simple" && !VIEWS_SIM.some((v) => v[0] === S.view) ? `<div class="backsimple"><button class="btn p" data-act="go" data-v="simple">⬅ Revenir à l'écran Simple</button></div>` : "";
  m.innerHTML = back + banner + fn();
  m.scrollTop = top;
  afterRender();
}
function labelCells() {
  document.querySelectorAll("#main table").forEach((t) => {
    const heads = [...t.querySelectorAll("thead th")].map((x) => FDCI18N.tr(x.textContent.replace(/\s+/g, " ").trim()));
    t.querySelectorAll("tbody tr").forEach((tr) => [...tr.children].forEach((td, i) => { if (!td.children.length && !td.textContent.trim()) td.innerHTML = ""; if (!td.hasAttribute("data-l")) td.setAttribute("data-l", td.colSpan > 1 ? "" : (heads[i] || "")); }));
  });
}
const SHORT = { simple: "Simple", home: "Journée", team: "Équipe", import: "Import", beds: "Étage 1", excl: "Exclues", prep: "Prépa.", result: "Répart.", sheets: "Feuilles" };
function renderPbar() {
  const i = VIEWS.findIndex((v) => v[0] === S.view), cur = $("#pcur"), st = S.st ? navStatus() : {};
  const name = i >= 0 ? VIEWS[i][1] : S.view === "settings" ? "Paramètres" : S.view === "archive" ? "Archive" : S.view === "help" ? "Comment ça marche ?" : "Menu";
  const dots = VIEWS.map(([k], j) => `<i class="${j === i ? "cur" : st[k] === "✓" ? "ok" : st[k] === "!" ? "warn" : ""}"></i>`).join("");
  cur.innerHTML = `<span class="dots">${dots}</span><b>${h(name)}</b><small>${i >= 0 ? `Étape ${i + 1}/${VIEWS.length} · toucher = menu` : "toucher = menu"}</small>`;
  const pv = VIEWS[i - 1], nx = VIEWS[i + 1];
  $("#pprev").innerHTML = pv ? `<span>‹</span><small>${SHORT[pv[0]]}</small>` : "<span>‹</span>"; $("#pnext").innerHTML = nx ? `<span>›</span><small>${SHORT[nx[0]]}</small>` : "<span>›</span>";
  $("#pprev").disabled = i <= 0; $("#pnext").disabled = i < 0 || i >= VIEWS.length - 1;
}
function afterRender() {
  labelCells(); renderPbar();
  if (S.pop) { const q = S.pop; S.pop = null; const t = document.querySelector(`#main [data-n="${q}"]`); if (t) { const e = t.closest(".room,.chip") || t; e.classList.add("popit"); } }
  document.querySelectorAll("#main table").forEach((t) => { if (!t.parentElement.classList.contains("tw") && !t.closest(".tw")) { const w = document.createElement("div"); w.className = "tw"; t.replaceWith(w); w.appendChild(t); } });
  const dz = document.getElementById("drop");
  if (dz) {
    ["dragover", "dragenter"].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add("over"); }));
    ["dragleave", "drop"].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove("over"); }));
    dz.addEventListener("drop", (e) => { const f = e.dataTransfer.files[0]; if (f) doImport(f); });
  }
}

/* ------------------------------------------------------------------ 1. Journée */
function nextAction() {
  const st = S.st, d = st.day, v = st.validated_plan;
  const bedsBad = st.rooms.some((x) => x.floor === 1 && (x.bed == null || !x.bed_confirmed || x.bed_dirty));
  if (d.finished_at) return { ic: "✅", t: "Journée terminée et archivée", s: "Tout est sauvegardé. Changez de date pour une nouvelle journée.", v: "sheets", l: "Voir les archives" };
  if (!d.present_today.length) return { ic: "👥", t: "Choisir les personnes présentes", s: "Première étape de la journée.", v: "team", l: "Ouvrir l'équipe" };
  if (!st.day_rooms.length) return { ic: "📥", t: "Importer le PDF du jour", s: "Fichier « Détails du ménage ».", v: "import", l: "Importer" };
  if (bedsBad) return { ic: "🛏", t: "Confirmer l'étage 1 (Twin / DBL)", s: "Une configuration est à confirmer.", v: "beds", l: "Ouvrir l'étage 1" };
  if (st.plan) return { ic: "🔎", t: "Examiner et valider la répartition", s: "Une proposition est prête.", v: "result", l: "Voir la proposition" };
  if (v) return d.sheets_at ? { ic: "🏁", t: "Terminer la journée", s: "Feuilles ouvertes : vous pouvez archiver.", v: "result", l: "Terminer" } : { ic: "🖨", t: "Imprimer / télécharger les feuilles", s: "Répartition validée.", v: "sheets", l: "Ouvrir les feuilles" };
  if (st.readiness.length) return { ic: "⚙", t: "Régler la préparation", s: st.readiness.length + " point(s) à régler avant de générer.", v: "prep", l: "Ouvrir la préparation" };
  return { ic: "🎲", t: "Générer la répartition", s: "Tout est prêt.", v: "prep", l: "Ouvrir la préparation" };
}
function vHome() {
  const st = S.st, d = st.day, rd = st.readiness;
  const bedsBad = st.rooms.filter((x) => x.floor === 1 && (x.bed == null || !x.bed_confirmed || x.bed_dirty)).length;
  const nEx = Object.keys(st.exclusions).length;
  const plan = st.plan, val = st.validated_plan;
  const step = (cls, ic, title, sub, view, label) => `<div class="step ${cls}"><div class="ic">${ic}</div><div class="t"><b>${title}</b><small>${sub}</small></div><button class="btn sm" data-act="go" data-v="${view}">${label}</button></div>`;
  const na = nextAction();
  return `<h1>${h(frDate(S.date))}</h1><p class="sub">Parcours conseillé : de haut en bas. Rien n'est enregistré définitivement sans votre validation.</p>
  <div class="next"><div class="nic">${na.ic}</div><div class="nt"><small>PROCHAINE ÉTAPE</small><b>${h(na.t)}</b><span>${h(na.s)}</span></div><button class="btn g" data-act="go" data-v="${na.v}">${h(na.l)} ›</button></div>
  <h2 style="margin-top:18px">Toutes les étapes</h2>
  <div class="steps">
   ${step(d.present_today.length ? "ok" : "", d.present_today.length ? "✓" : "1", "Équipe du jour", d.present_today.length ? `${d.present_today.length} présente(s) aujourd'hui · ${d.present_tomorrow.length} prévue(s) demain` : "Sélectionnez les femmes de chambre présentes", "team", "Ouvrir")}
   ${step(st.day_rooms.length ? "ok" : "", st.day_rooms.length ? "✓" : "2", "Import du fichier", st.day_rooms.length ? `${st.day_rooms.length} chambres · ${h(d.import_name || "ajout manuel")}` : "Importez le PDF « Détails du ménage »", "import", "Ouvrir")}
   ${step(bedsBad ? "warn" : "ok", bedsBad ? "!" : "✓", "Configuration Twin/DBL (1er étage)", bedsBad ? `${bedsBad} chambre(s) à confirmer ou à définir` : "Configuration confirmée", "beds", "Ouvrir")}
   ${step("", "4", "Chambres exclues", nEx ? `${nEx} chambre(s) exclue(s)` : "Aucune chambre exclue", "excl", "Ouvrir")}
   ${step(rd.length ? "" : "ok", rd.length ? "5" : "✓", "Préparation", rd.length ? `${rd.length} point(s) à régler avant de générer` : "Prêt à générer", "prep", "Ouvrir")}
   ${step(val && !plan ? "ok" : "", val && !plan ? "✓" : "6", "Répartition", val && !plan ? `Validée (version ${val.version})` : plan ? "Proposition en cours (à valider)" : "Pas encore générée", "result", "Ouvrir")}
   ${step("", "7", "Feuilles PDF & historique", "Imprimer, exporter, retrouver une ancienne journée", "sheets", "Ouvrir")}
  </div>
  ${st.carry_in.length ? `<div class="msg info" style="margin-top:14px">📌 <b>${st.carry_in.length} chambre(s) reportée(s) d'un jour précédent :</b> ${st.carry_in.map((c) => c.number + (c.ls ? " (LS)" : "")).join(", ")}. Elles seront retrouvées à l'import.</div>` : ""}`;
}


/* ------------------------------------------------------------------ Mode Simple, aide, bascule */
const HELP = [
 [
  "Une journée en 5 gestes (mode Simple)",
  [
   "Qui travaille ? Touchez les prénoms des personnes présentes. Exemple : Kelvin, Céline et Sam sont là → touchez ces trois prénoms, ils se cochent ✓. Pour une nouvelle personne : écrivez son prénom puis « Ajouter ».",
   "Étage prioritaire (facultatif). Exemple : Céline préfère l'étage 2 → choisissez « 2e étage » à côté de son prénom. Elle recevra surtout des chambres de cet étage, sans avoir plus de chambres que les autres. Laissez « Aucun » si peu importe.",
   "Le fichier. Touchez « Choisir le fichier PDF » et prenez le PDF « Détails du ménage ». L'application lit toute seule les chambres, les départs (DEP) et les recouches (REC).",
   "Strict ou flexible ? Exemple avec une limite de 15 : en Strict, personne n'aura plus de 15 unités. En Flexible, une personne peut dépasser, et l'application vous le signale.",
   "PC aujourd'hui ? Choisissez Oui ou Non. L'application désigne elle-même qui s'en occupe (la personne la moins chargée).",
   "Générer, vérifier, valider. Touchez « Générer la répartition », regardez le résultat, déplacez une chambre si besoin, puis « Valider ». Ensuite, « Feuilles » pour imprimer."
  ]
 ],
 [
  "Lire une chambre (les pastilles)",
  [
   ["chips"],
   "La lettre sur la bande de gauche indique le type : D (bleu) = départ, R (vert) = recouche. Le numéro est celui de la chambre.",
   "Exemple : « 108 T » = chambre 108, départ, lits jumelés (Twin). « 116 » = chambre 116, recouche, lit double (DBL). « LS » = traitée comme un départ."
  ]
 ],
 [
  "Comment la charge est calculée",
  [
   "Chaque chambre compte pour 1, Twin ou DBL, départ ou recouche. Le PC compte pour 3. Exemple : 12 chambres + le PC = 15 unités, donc la limite de 15 est atteinte.",
   "Le but : que chacune ait presque la même charge, et que ce soit équitable d'un jour à l'autre (l'application se souvient des jours précédents). L'étage 1 est distribué en premier, puis les étages 2 et 3 par blocs cohérents."
  ]
 ],
 [
  "Le PC et ses tâches",
  [
   "En mode Avancé (écran Préparation), cochez les tâches du PC. Exemple : cochez « Poubelles côté parking » et « Toilettes du bas (réception) » : elles s'impriment sur la feuille avec une case à cocher.",
   "Si vous ne cochez aucune tâche, la feuille affiche simplement « PC À EFFECTUER ». En mode Simple, toutes les tâches habituelles sont prises."
  ]
 ],
 [
  "Les tâches à effectuer sur la feuille",
  [
   "Chaque feuille contient un cadre « TÂCHES À EFFECTUER ». Deux façons de l'utiliser :",
   "A. Le laisser vide : imprimez la feuille, le cadre est vide (lignes en pointillés), vous écrivez à la main.",
   "B. L'écrire dans l'appli : sur l'écran Répartition, dans la carte de la personne, remplissez « Tâches à effectuer » (une tâche par ligne). Exemple : « Couloir étage 2 à aspirer » puis à la ligne « Linge sale étage 3 : descendre ». Ces lignes s'impriment dans le cadre. C'est possible même après la validation, tant que la journée n'est pas terminée."
  ]
 ],
 [
  "Corriger la répartition",
  [
   "Pour déplacer une chambre, touchez son numéro puis choisissez la personne. Exemple : la 204 va de Sam à Kelvin → touchez « 204 », choisissez Kelvin.",
   "Si une personne a trop de chambres, l'application vous prévient en orange ou en rouge. Rien n'est définitif avant « Valider ». Après validation, « Modifier (nouvelle version) » permet de corriger."
  ]
 ],
 [
  "Les règles à connaître",
  [
   "Twin ou DBL vient toujours de votre configuration (écran Étage 1), jamais du PDF. Les étages 2 et 3 sont toujours DBL, sauf si vous activez l'option dans Paramètres › Règles.",
   "Une chambre exclue n'est jamais attribuée ni comptée. Seuls les départs (DEP) et les LS peuvent être reportés au lendemain, jamais une recouche.",
   "Exemple de report : il reste 3 départs que personne ne peut faire dans la limite → en mode Avancé, choisissez-les comme reports : ils s'ajoutent au travail de demain."
  ]
 ],
 [
  "Mode Simple ou Avancé",
  [
   "Simple : un seul écran guidé, idéal pour aller vite. Avancé : tous les écrans (équipe, import, étage 1, exclusions, préparation, reports, historique) et tous les réglages. Changez avec le bouton Simple / Avancé en haut, à côté du ?."
  ]
 ],
 [
  "Si quelque chose bloque",
  [
   "Un message orange ou rouge explique ce qu'il reste à faire : suivez-le, le bouton Générer se débloque tout seul.",
   "Les données sont gardées sur cet appareil. Pensez à exporter une sauvegarde dans Paramètres › Sauvegardes. Le bouton « ? » en haut rouvre cette aide à tout moment."
  ]
 ],
 [
  "Petit lexique",
  [
   "FDC : femme de chambre. Exemple : « 3 FDC aujourd'hui » veut dire trois personnes qui font les chambres.",
   "DEP : départ, le client est parti, la chambre est à refaire entièrement. REC : recouche, le client reste, la chambre est rafraîchie.",
   "Twin : deux lits séparés. DBL : un lit double. Exemple : « 108 T » = chambre 108 en Twin.",
   "LS : traitée comme un départ. PC : le poste commun (accueil, hall, toilettes du bas…), compté 3 unités de charge.",
   "Passe : le numéro de la tournée de la personne, imprimé en haut de sa feuille. Exemple : « 2 » pour la deuxième passe."
  ]
 ],
 [
  "Questions fréquentes",
  [
   "Pourquoi une personne a-t-elle moins de chambres ? Exemple : elle a le PC (3 unités) ou un étage prioritaire. Regardez la barre de charge : toutes les barres doivent être proches.",
   "Je me suis trompé après avoir validé : que faire ? Touchez « Modifier (nouvelle version) », corrigez, puis validez à nouveau. L'ancienne version reste dans l'historique.",
   "La feuille doit être dans une autre langue : où ? Sur l'écran Répartition, dans la carte de la personne, choisissez « Feuille » : Français ou English.",
   "L'appli marche-t-elle sans internet ? Oui, une fois installée. Les données restent sur l'appareil : exportez une sauvegarde de temps en temps."
  ]
 ]
];

document.addEventListener("input", (e) => { const t = e.target; if (t && t.matches && t.matches("textarea.todo")) { const n = t.value.split("\n").filter((l) => l.trim()).length, b = document.querySelector(`[data-todon="${t.dataset.f}"]`); if (b) { b.textContent = n + "/12"; b.classList.toggle("over", n > 12); } } });
const HELP_ICONS = ["🚀", "🔎", "⚖️", "🧹", "📝", "🔧", "📏", "🔀", "🆘", "📖", "❓"];
function vHelp() {
  const mini = `<div class="minisheet" data-notr aria-hidden="true"><div class="mh">TÂCHES À EFFECTUER</div><div class="ml"><i>Couloir étage 2 à aspirer</i></div><div class="ml"><i>Linge sale étage 3 : descendre</i></div><div class="ml"></div><div class="ml"></div></div>`;
  const jump = `<div class="helpjump">${HELP.map(([t], i) => `<button data-act="helpGo" data-i="${i}"><span data-notr>${HELP_ICONS[i] || "•"}</span>${h(t)}</button>`).join("")}</div>`;
  return `<div class="row"><button class="btn" data-act="helpBack">← Retour</button></div><h1>Comment ça marche ?</h1><p class="sub">Touchez un titre pour l'ouvrir. Chaque rubrique donne un exemple. Cette aide est toujours disponible avec le bouton ? en haut.</p>
  <div class="helplay">${jump}<div class="helpbody">
  ${HELP.map(([t, ps], i) => `<details class="card helpd ${i === 0 ? "steps" : ""}" id="help${i}" ${i === 0 ? "open" : ""}><summary><span class="hi" data-notr>${HELP_ICONS[i] || "•"}</span>${h(t)}</summary><div class="col" style="margin-top:10px">${ps.map((p) => Array.isArray(p) ? `<div class="chips helpchips" data-notr><span class="chip dep">108<i>T</i></span><span class="chip rec">116</span><span class="chip dep">214<i>LS</i></span><span class="chip rec">307</span></div>` : `<p class="${i >= 9 || (i !== 0 && /Exemple|Example|Przykład|Esempio/.test(p)) ? "ex" : ""}" style="margin:0">${h(p)}</p>`).join("")}${i === 4 ? mini : ""}</div></details>`).join("")}</div></div>`;
}
async function simpleAutoReport(pid) {
  if (getMode() !== "simple" || !pid) return [];
  const r = await api("POST", "/api/plan/autoreport", { id: pid });
  return (r && r.auto_reported) || [];
}
function autoReportToast(moved, base) {
  toast(moved.length ? `${moved.length} chambre(s) reportée(s) au lendemain automatiquement : ${moved.join(", ")}.` : base);
}
function vSimple() {
  const st = S.st, d = st.day, ed = st.editable, rd = st.readiness, rooms = st.day_rooms, ex = st.exclusions, cap = st.settings.cap;
  if (!ed) return `<h1>Répartition du jour</h1><div class="card"><div class="msg ok" style="margin:0 0 12px">${d.finished_at ? "✔ Journée terminée et archivée." : "Cette journée est déjà validée."}</div><div class="row"><button class="btn g big" data-act="go" data-v="result">Voir la répartition</button><button class="btn big" data-act="go" data-v="sheets">Feuilles</button></div></div>`;
  const act = st.fdc.filter((f) => f.active), nP = d.present_today.length;
  const no = (n, ok) => `<span class="stepno" ${ok ? 'style="background:var(--ok)"' : ""}>${ok ? "✓" : n}</span>`;
  // 1. équipe
  const s1 = `<div class="card"><div class="sh">${no(1, nP > 0)}<b>Qui travaille aujourd'hui ?</b></div><p class="small muted" style="margin:0 0 10px">Touchez les prénoms des personnes présentes.</p>
   ${act.length ? `<div class="row" style="gap:8px">${act.map((f) => `<button class="toggle ${d.present_today.includes(f.id) ? "on" : ""}" data-act="pres" data-k="today" data-id="${f.id}">${d.present_today.includes(f.id) ? "✓ " : ""}${h(f.name)}</button>`).join("")}</div>` : `<p class="muted">Aucune personne dans la liste : ajoutez la première ci-dessous.</p>`}
   <div class="sep"></div><div class="row"><input type="text" id="newfdc" placeholder="Prénom / nom de la nouvelle personne"><button class="btn p" data-act="addFdc">Ajouter</button></div>
   ${nP ? `<div class="sep"></div><div class="col"><b>Étage prioritaire <span class="muted" style="font-weight:400">(facultatif)</span></b><span class="small muted">Si une personne préfère un étage, l'appli essaie de lui donner des chambres de cet étage. Le nombre de chambres reste équitable.</span>
    <div class="fpseg">${act.filter((f) => d.present_today.includes(f.id)).map((f) => { const v = (d.floor_pref || {})[f.id] || 0; return `<div class="fprow"><b>${h(f.name)}</b><div class="seg" role="group">${[[0, "Aucun"], [1, "1"], [2, "2"], [3, "3"]].map(([n, l]) => `<button data-act="fpset" data-id="${f.id}" data-v="${n}" class="${v === n ? "on" : ""}" aria-pressed="${v === n}">${l}</button>`).join("")}</div></div>`; }).join("")}</div></div>` : ""}</div>`;
  // 2. fichier
  const cnt = { dep: 0, rec: 0, ls: 0 }; rooms.forEach((r) => { if (r.cat === "DEP") cnt.dep++; else if (r.cat === "REC") cnt.rec++; if (r.ls) cnt.ls++; });
  const probs = rooms.filter((r) => r.cat == null || r.issues.some((i) => i[0] === "inconnue") || (r.issues.some((i) => ["doublon", "report_absent"].includes(i[0])) && !r.ack));
  const info = S.importInfo;
  const s2 = `<div class="card"><div class="sh">${no(2, rooms.length > 0 && !probs.length)}<b>Fichier des chambres sales</b></div>
   ${rooms.length ? `<p style="margin:0 0 10px"><b>${rooms.length} chambres lues · ${cnt.dep} départs (dont ${cnt.ls} LS) · ${cnt.rec} recouches</b></p>` : `<p class="small muted" style="margin:0 0 10px">Choisissez le PDF « Détails du ménage » : l'application lit les chambres toute seule.</p>`}
   <label class="btn ${rooms.length ? "" : "g"} big filebtn">${rooms.length ? "📥 Changer de fichier" : "📥 Choisir le fichier PDF"}<input type="file" id="file" accept=".pdf,application/pdf" hidden></label>
   ${info && info.warnings && info.warnings.length ? info.warnings.map((w) => `<div class="msg warn" style="margin-top:10px">${h(w)}</div>`).join("") : ""}
   ${probs.length ? `<div class="sep"></div><b class="small">Chambres à vérifier :</b>${probs.map((r) => `<div class="row" style="margin-top:8px;align-items:center"><b style="min-width:46px;font-size:18px">${r.number}</b>
     ${r.cat == null ? `<select data-change="cat" data-n="${r.number}" style="width:auto"><option value="" selected>— DEP / REC —</option><option value="DEP">DEP</option><option value="REC">REC</option></select>` : ""}
     ${r.issues.some((i) => ["doublon", "report_absent"].includes(i[0])) && !r.ack ? `<button class="btn sm g" data-act="ackRoom" data-n="${r.number}">Confirmer</button>` : ""}
     <button class="btn sm d" data-act="rmRoom" data-n="${r.number}">${r.issues.some((i) => i[0] === "report_absent") ? "✓ Déjà fait" : "Supprimer"}</button><span class="small">${issueBadges(r)}</span></div>`).join("")}` : ""}</div>`;
  // 3. strict / flexible
  const opt = (on, act, v, t, sub) => `<button class="bigopt ${on ? "on" : ""}" data-act="${act}" data-v="${v}" aria-pressed="${on}"><b>${on ? "✓ " : ""}${t}</b><small>${sub}</small></button>`;
  const s3 = `<div class="card"><div class="sh">${no(3, true)}<b>Strict ou flexible ?</b></div><div class="optrow">${opt(d.strict, "simpleStrict", 1, "Strict", `Jamais plus de ${cap} unités par personne`)}${opt(!d.strict, "simpleStrict", 0, "Flexible", "On peut dépasser, c'est signalé")}</div></div>`;
  // 4. PC
  const s4 = `<div class="card"><div class="sh">${no(4, true)}<b>PC aujourd'hui ?</b></div><div class="optrow">${opt(!d.pc_on, "simplePc", 0, "Non, pas de PC", "")}${opt(d.pc_on, "simplePc", 1, "Oui, avec un PC", `${st.settings.pc_units} unités · l'application choisit qui le fait`)}</div>
   ${d.pc_on ? `<p class="small muted" style="margin:10px 0 0">Tâches du PC : toutes les tâches habituelles (modifiables en mode Avancé).</p>` : ""}</div>`;
  // 5. vérification + générer
  const ctl = (r) => r.floor === 1 || st.settings.floors23_edit;
  const bedsUnk = st.rooms.some((r) => ctl(r) && r.bed == null), bedsBad = st.rooms.some((r) => ctl(r) && (r.bed == null || !r.bed_confirmed || r.bed_dirty));
  const exl = Object.keys(ex).map(Number).sort((a, b) => a - b);
  const absCarry = ed ? rooms.filter((r) => r.issues.some((i) => i[0] === "report_absent") && !r.ack) : [];
  const shown = rd.filter((p) => !["bed_check", "excl_check", "bed_dirty", "bed", "excl_ack"].includes(p.code) && !(p.code === "ack" && absCarry.some((r) => p.msg.startsWith(`Chambre ${r.number} :`))));
  const carryBox = absCarry.length ? `<div class="msg warn" style="margin:0 0 10px"><b>Reportée(s) d'hier, absente(s) du fichier du jour</b><p class="small" style="margin:4px 0 8px">Si elle a déjà été faite hier (même notée au stylo), touchez « Déjà faite ». Sinon, gardez-la dans la liste du jour.</p>${absCarry.map((r) => `<div class="row" style="align-items:center;margin-top:6px"><span class="room mini">${r.number}</span><span style="flex:1"></span><button class="btn sm g" data-act="rmRoom" data-n="${r.number}">✓ Déjà faite</button><button class="btn sm" data-act="ackRoom" data-n="${r.number}">La garder</button></div>`).join("")}</div>` : "";
  const ready = rd.every((p) => p.code === "bed_check" || p.code === "excl_check");
  const bedLine = bedsBad ? `<div class="msg warn" style="margin:0 0 10px"><b>Twin / DBL à confirmer</b><div class="row" style="margin-top:8px">${bedsUnk ? `<button class="btn" data-act="go" data-v="beds">Ouvrir l'étage 1</button>` : `<button class="btn g" data-act="bedsOk">✔ Tout confirmer tel quel</button><button class="btn" data-act="go" data-v="beds">Voir / modifier</button>`}</div></div>`
    : `<div class="row" style="align-items:center;margin:0 0 10px"><span>✓ Twin / DBL du 1er étage : confirmés</span><button class="btn sm" data-act="go" data-v="beds">Voir / modifier</button></div>`;
  const exLine = `<div class="row" style="align-items:center;margin:0 0 10px"><span>${exl.length ? "Chambres exclues :" : "Chambres exclues : aucune"}</span>${exl.map((n) => `<span class="room ex mini">${n}</span>`).join("")}<button class="btn sm" data-act="go" data-v="excl">Voir / modifier</button></div>`;
  const s5 = `<div class="card"><div class="sh">${no(5, false)}<b>Vérification rapide</b></div>${bedLine}${exLine}${exPending()}${carryBox}
   <p class="small muted" style="margin:0 0 10px">Reports au lendemain : automatiques. En mode Strict, les départs en trop (au-delà de la limite) sont reportés tout seuls ; en Flexible, rien n'est reporté. Pour choisir soi-même les reports, passez en mode Avancé.</p>
   ${shown.length ? `<div class="msg bad" style="margin:0 0 10px"><b>Il reste à faire :</b><ul>${shown.map((p) => `<li>${h(p.msg)}</li>`).join("")}</ul>${shown.some((p) => p.code === "report_missing") && ed ? `<div class="row" style="margin-top:8px"><button class="btn g" data-act="carryDone">✓ Déjà faite(s) : les retirer</button><button class="btn" data-act="applyCarry">Ajouter à aujourd'hui</button></div>` : ""}</div>` : ""}
   ${st.plan || st.validated_plan ? `<div class="msg info" style="margin:0 0 10px">Une répartition existe déjà pour cette journée. <button class="btn sm" data-act="go" data-v="result">Voir la répartition</button></div>` : ""}
   <button class="btn g big" data-act="simpleGen" ${ready ? "" : "disabled"} style="width:100%">${st.plan ? "REFAIRE LA RÉPARTITION" : "GÉNÉRER LA RÉPARTITION"}</button></div>`;
  const done = [nP > 0, rooms.length > 0 && !probs.length, true, true, !!(st.plan || st.validated_plan)];
  const prog = `<div class="prog" aria-hidden="true">${["Équipe", "Fichier", "Mode", "PC", "Répartition"].map((l, i) => `<span class="${done[i] ? "ok" : ""}"><i>${done[i] ? "✓" : i + 1}</i>${l}</span>`).join("")}</div>`;
  return `<h1>Répartition du jour</h1><p class="sub"><b>${h(frDate(S.date))}</b></p>${prog}<p class="sub">Quatre étapes, puis la répartition se fait toute seule.</p>${s1}<div class="simplegrid">${s2}<div>${s3}${s4}</div></div>${s5}`;
}

/* ------------------------------------------------------------------ 2. Équipe */
function vTeam() {
  const st = S.st, d = st.day, ed = st.editable;
  const rows = st.fdc.map((f) => {
    const today = d.present_today.includes(f.id), tom = d.present_tomorrow.includes(f.id);
    const nm = S.editFdc === f.id ? `<input type="text" id="ren" value="${h(f.name)}" data-id="${f.id}" style="width:170px"> <button class="btn sm p" data-act="renOk" data-id="${f.id}">OK</button> <button class="btn sm" data-act="renNo">Annuler</button>` : `<b>${h(f.name)}</b> ${f.active ? "" : '<span class="tag warn">désactivée</span>'}`;
    return `<tr><td>${nm}</td><td>${f.active ? `<button class="toggle ${today ? "on" : ""}" data-act="pres" data-k="today" data-id="${f.id}" ${ed ? "" : "disabled"}>${today ? "✓ Présente" : "Aujourd'hui"}</button>` : ""}</td>
      <td>${f.active ? `<button class="toggle tom ${tom ? "on" : ""}" data-act="pres" data-k="tomorrow" data-id="${f.id}">${tom ? "✓ Prévue" : "Demain"}</button>` : ""}</td>
      <td><div class="seg" role="group" aria-label="Langue de la feuille"><button data-act="fdcLang" data-id="${f.id}" data-l="fr" class="${f.lang !== "en" ? "on" : ""}">FR</button><button data-act="fdcLang" data-id="${f.id}" data-l="en" class="${f.lang === "en" ? "on" : ""}">EN</button></div></td>
      <td class="right"><button class="btn sm" data-act="renStart" data-id="${f.id}">Renommer</button> <button class="btn sm ${f.active ? "d" : ""}" data-act="actv" data-id="${f.id}" data-v="${f.active ? 0 : 1}">${f.active ? "Désactiver" : "Réactiver"}</button></td></tr>`;
  }).join("");
  return `<h1>Équipe</h1><p class="sub">La liste est permanente : vous ne ressaisissez jamais les noms. Cliquez sur les boutons pour indiquer qui travaille aujourd'hui et demain, et la langue de sa feuille (FR ou EN). Le choix est mémorisé pour chaque personne et modifiable quand vous voulez.</p>
  <div class="card"><table class="team"><thead><tr><th>Nom</th><th>Aujourd'hui (${h(S.date)})</th><th>Demain</th><th>Feuille</th><th></th></tr></thead><tbody>${rows || `<tr><td colspan="5" class="muted">Aucune personne. Ajoutez la première ci-dessous.</td></tr>`}</tbody></table>
  <div class="sep"></div><div class="row"><input type="text" id="newfdc" placeholder="Prénom / nom de la nouvelle personne"><button class="btn p" data-act="addFdc">Ajouter</button></div></div>
  <p class="muted small">Désactiver une personne la retire des listes sans effacer son historique.</p>`;
}

/* ------------------------------------------------------------------ 3. Import */
async function doImport(file, confirm) {
  if (!file) return;
  const buf = await file.arrayBuffer();
  const q = `/api/import?date=${S.date}&name=${encodeURIComponent(file.name)}${confirm ? "&confirm=1" : ""}`;
  const r = await run(() => api("POST", q, null, buf));
  if (!r) return;
  if (r.needs_confirm) {
    if (window.confirm(r.message)) return doImport(file, true);
    return;
  }
  S.importInfo = r;
  await reload();
  toast(`${r.count} chambres détectées. Vérifiez la liste ci-dessous.`);
}
function issueBadges(r) {
  return r.issues.map((i) => `<div class="small ${["inconnue", "ambigu", "doublon", "report_absent"].includes(i[0]) ? "" : "muted"}" style="color:${["inconnue", "ambigu", "doublon", "report_absent"].includes(i[0]) ? "var(--bad)" : "var(--warn)"}">⚠ ${h(i[1])}</div>`).join("");
}
function vImport() {
  const st = S.st, ed = st.editable, rooms = st.day_rooms, ex = st.exclusions;
  const cnt = { dep: 0, rec: 0, ls: 0, none: 0 };
  rooms.forEach((r) => { if (r.cat === "DEP") cnt.dep++; else if (r.cat === "REC") cnt.rec++; else cnt.none++; if (r.ls) cnt.ls++; });
  const info = S.importInfo;
  const exIn = rooms.filter((r) => ex[r.number] !== undefined);
  const present = new Set(rooms.map((r) => r.number));
  const missing = [].concat(...Object.values(FLOORS)).filter((n) => !present.has(n));
  const body = rooms.map((r) => {
    const unk = r.issues.some((i) => i[0] === "inconnue");
    const needAck = r.issues.some((i) => ["doublon", "report_absent"].includes(i[0])) && !r.ack;
    return `<tr class="${unk || r.cat == null ? "over" : ""}"><td class="num"><b>${r.number}</b></td><td class="hp">${r.floor}</td>
      <td class="small muted hp">${h(r.pdf_type || "—")}</td><td class="small muted hp">${h(r.pdf_status || (r.source === "manuel" ? "ajout manuel" : "report"))}</td>
      <td><select data-change="cat" data-n="${r.number}" ${ed ? "" : "disabled"}>${r.cat == null ? '<option value="" selected>— choisir —</option>' : ""}<option value="DEP" ${r.cat === "DEP" ? "selected" : ""}>DEP</option><option value="REC" ${r.cat === "REC" ? "selected" : ""}>REC</option></select> ${r.ls ? '<span class="tag ls">LS → DEP</span>' : ""}</td>
      <td>${issueBadges(r)}${ex[r.number] !== undefined ? '<div class="small" style="color:var(--bad)">⛔ Chambre exclue de la répartition</div>' : ""}</td>
      <td class="right" style="white-space:nowrap">${needAck && ed ? `<button class="btn sm g" data-act="ackRoom" data-n="${r.number}">Confirmer</button> ` : ""}${ed ? `<button class="btn sm d" data-act="rmRoom" data-n="${r.number}">${r.issues.some((i) => i[0] === "report_absent") ? "✓ Déjà fait" : "Supprimer"}</button>` : ""}</td></tr>`;
  }).join("");
  return `<h1>Import du fichier quotidien</h1><p class="sub">Importez le PDF « Détails du ménage ». Les mentions Twin/DBL du fichier sont <b>ignorées</b> : seule votre configuration de l'écran « Étage 1 » compte.</p>
  ${ed ? `<div class="drop" id="drop"><p class="dd"><b>Glissez le PDF ici</b> ou</p><label class="btn g big filebtn">📥 Choisir le fichier PDF<input type="file" id="file" accept=".pdf,application/pdf" hidden></label></div>` : ""}
  ${info && info.warnings && info.warnings.length ? info.warnings.map((w) => `<div class="msg warn" style="margin-top:12px">${h(w)}</div>`).join("") : ""}
  ${st.carry_in.length ? `<div class="msg info" style="margin-top:12px">📌 Reportée(s) d'un jour précédent : <b>${st.carry_in.map((c) => c.number + (c.ls ? " (LS)" : "")).join(", ")}</b>. Elles sont comptées une seule fois, même si elles figurent aussi dans le fichier du jour.${ed && st.carry_in.some((c) => !present.has(c.number)) ? ` <button class="btn sm p" data-act="applyCarry">Ajouter celles qui manquent à la liste</button> <button class="btn sm g" data-act="carryDone">✓ Déjà faites : les retirer</button>` : ""}</div>` : ""}
  ${rooms.length ? `<h2>Chambres détectées</h2>
  <div class="kpis"><div class="kpi"><b>${rooms.length}</b><span>chambres</span></div><div class="kpi"><b>${cnt.dep}</b><span>départs (dont ${cnt.ls} LS)</span></div><div class="kpi"><b>${cnt.rec}</b><span>recouches</span></div>${cnt.none ? `<div class="kpi" style="background:var(--badbg)"><b>${cnt.none}</b><span>à préciser</span></div>` : ""}</div>
  ${exIn.length ? `<div class="msg warn" style="margin-top:12px">⛔ <b>Chambre(s) exclue(s) présente(s) dans le fichier :</b> ${exIn.map((r) => `${r.number} ${ex[r.number] ? '<span class="tag ok">confirmée</span>' : `<button class="btn sm g" data-act="exAck" data-n="${r.number}">Garder exclue</button> <button class="btn sm" data-act="exOff" data-n="${r.number}">Réactiver</button>`}`).join(" &nbsp;·&nbsp; ")}</div>` : ""}
  <div class="card" style="margin-top:12px"><table class="imp"><thead><tr><th>N°</th><th>Ét.</th><th>Type (info)</th><th>Statut du fichier</th><th>Catégorie</th><th>Contrôles</th><th></th></tr></thead><tbody>${body}</tbody></table></div>` : ""}
  ${ed ? `<div class="card"><b>Ajouter une chambre oubliée</b><div class="row" style="margin-top:8px"><select id="addn"><option value="">N° de chambre…</option>${missing.map((n) => `<option>${n}</option>`).join("")}</select>
  <select id="addc"><option>DEP</option><option>REC</option></select><button class="btn p" data-act="addRoom">Ajouter</button></div></div>` : ""}`;
}

/* ------------------------------------------------------------------ 4. Étage 1 */
function vBeds() {
  const st = S.st, by = Object.fromEntries(st.rooms.map((r) => [r.number, r]));
  const all = !!st.settings.floors23_edit, ctl = (r) => r.floor === 1 || all;
  const unsure = st.rooms.filter((r) => ctl(r) && (r.bed == null || !r.bed_confirmed)).length;
  const dirty = st.rooms.filter((r) => ctl(r) && r.bed_dirty).map((r) => r.number);
  const cell = (n, lock) => { const r = by[n]; const cls = r.bed == null ? "unk" : r.bed === "DBL" ? "dbl" : "twin"; const flag = ctl(r) && (r.bed == null || !r.bed_confirmed); const mod = ctl(r) && r.bed_dirty;
    return `<div class="room ${cls} ${lock ? "locked" : ""}" ${lock ? "" : `data-act="bed" data-n="${n}"`} title="${lock ? "Toujours DBL" : "Cliquer pour changer"}">${n}${flag ? `<small title="${r.bed == null ? "À définir" : "À confirmer"}">!</small>` : mod ? `<small class="mod" title="Modifiée : à confirmer">✎</small>` : ""}</div>`; };
  const f1 = st.rooms.filter((r) => r.floor === 1);
  return `<h1>Étage 1 · configuration Twin / DBL</h1><p class="sub">Cliquez sur une chambre pour changer sa configuration. Elle est mémorisée et seule référence pour la répartition. <b>Ceci n'a rien à voir avec l'exclusion</b> (écran suivant).</p>
  <div class="card"><div class="legend"><div class="item"><div class="room dbl">101</div><span><b>Chambre entourée = DBL</b> (lit double)</span></div><div class="item"><div class="room twin">102</div><span><b>Non entourée = Twin</b> (deux lits)</span></div><div class="item"><div class="room unk">103</div><span><b>À définir / à confirmer</b></span></div></div></div>
  ${unsure ? `<div class="msg warn">La configuration initiale a été lue sur la photo du livre. <b>${unsure} chambre(s)</b> sont à confirmer ou à définir.${f1.some((r) => r.bed == null) ? " Une chambre « à définir » doit être choisie avant de générer." : ""}</div>` : ""}
  ${dirty.length ? `<div class="msg warn">✎ <b>Vous avez modifié ${dirty.length} chambre(s) : ${dirty.join(", ")}.</b> Cliquez sur « Confirmer » pour enregistrer et valider ce changement.</div>` : ""}
  ${!unsure && !dirty.length ? `<div class="msg ok">✔ <b>Configuration confirmée et enregistrée.</b> Cliquez sur une chambre pour la modifier : le bouton « Confirmer » réapparaîtra.</div>` : ""}
  <div class="card"><h2 style="margin-top:0">1er étage — ${f1.filter((r) => r.bed === "DBL").length} DBL · ${f1.filter((r) => r.bed === "TWIN").length} Twin</h2><div class="floor">${FLOORS[1].map((n) => cell(n, false)).join("")}</div>
  ${unsure || dirty.length ? `<div class="row" style="margin-top:14px"><button class="btn g big" data-act="bedsOk" ${f1.some((r) => r.bed == null) ? "disabled" : ""}>✔ ${dirty.length && !unsure ? `Confirmer mes ${dirty.length} modification(s)` : "Tout confirmer tel quel"}</button></div>` : ""}</div>
  <div class="card"><h2 style="margin-top:0">${all ? `2ᵉ étage — ${FLOORS[2].filter((n) => by[n].bed === "DBL").length} DBL · ${FLOORS[2].filter((n) => by[n].bed === "TWIN").length} Twin` : "2ᵉ étage — toutes DBL (verrouillé)"}</h2><div class="floor">${FLOORS[2].map((n) => cell(n, !all)).join("")}</div></div>
  <div class="card"><h2 style="margin-top:0">${all ? `3ᵉ étage — ${FLOORS[3].filter((n) => by[n].bed === "DBL").length} DBL · ${FLOORS[3].filter((n) => by[n].bed === "TWIN").length} Twin` : "3ᵉ étage — toutes DBL (verrouillé)"}</h2><div class="floor">${FLOORS[3].map((n) => cell(n, !all)).join("")}</div></div>`;
}

/* ------------------------------------------------------------------ 5. Exclusions */
function exPending() {
  const st = S.st, ex = st.exclusions;
  const list = st.day_rooms.filter((r) => ex[r.number] === false).map((r) => r.number);
  if (!list.length || !st.editable) return "";
  return `<div class="msg warn" style="margin:12px 0"><b>⛔ À confirmer : chambre(s) exclue(s) mais présente(s) dans le fichier</b>
   ${list.map((n) => `<div class="row" style="margin-top:8px;align-items:center"><b style="font-size:18px;min-width:52px">${n}</b><button class="btn g" data-act="exAck" data-n="${n}">✔ Garder exclue</button><button class="btn" data-act="exOff" data-n="${n}">↩ Réactiver</button></div>`).join("")}</div>`;
}
function vExcl() {
  const st = S.st, ex = st.exclusions, inFile = new Set(st.day_rooms.map((r) => r.number)), ed = st.editable;
  const cell = (n) => `<div class="room ${ex[n] !== undefined ? "ex" : "plain"} ${inFile.has(n) ? "inf" : ""}" ${ed ? `data-act="excl" data-n="${n}"` : ""}>${n}</div>`;
  const list = Object.keys(ex).map(Number).sort((a, b) => a - b);
  return `<h1>Chambres exclues de la répartition</h1><p class="sub">Toutes les chambres sont attribuables par défaut. Cliquez pour exclure (travaux, indisponible, à ne pas nettoyer…) ou réactiver. <b>Indépendant du Twin/DBL.</b> Les exclusions du jour précédent sont reprises comme point de départ : vérifiez-les.</p>
  ${exPending()}
  ${[1, 2, 3].map((f) => `<div class="card"><h2 style="margin-top:0">${f === 1 ? "1er" : f + "ᵉ"} étage</h2><div class="floor">${FLOORS[f].map(cell).join("")}</div></div>`).join("")}
  <div class="card"><b>Liste des chambres exclues (${list.length})</b><div class="chips" style="margin-top:8px">${list.length ? list.map((n) => `<span class="room ex mini ${inFile.has(n) ? "inf" : ""}" title="${inFile.has(n) ? "Exclue, mais présente dans le fichier" : "Exclue"}">${n}</span>`).join("") : '<span class="muted">Aucune</span>'}</div>
  <p class="muted small">Une chambre exclue n'est jamais attribuée, jamais comptée dans la charge. Un point bleu = la chambre figure dans le PDF importé.</p></div>`;
}

/* ------------------------------------------------------------------ 6. Préparation */
function counts() {
  const st = S.st, ex = st.exclusions, beds = Object.fromEntries(st.rooms.map((r) => [r.number, r.bed]));
  const rooms = st.day_rooms.filter((r) => ex[r.number] === undefined);
  return { n: rooms.length, dep: rooms.filter((r) => r.cat === "DEP").length, rec: rooms.filter((r) => r.cat === "REC").length,
    tw: rooms.filter((r) => beds[r.number] === "TWIN").length, db: rooms.filter((r) => beds[r.number] === "DBL").length, rooms, excl: Object.keys(ex).length };
}
function vPrep() {
  const st = S.st, d = st.day, c = counts(), ed = st.editable, names = Object.fromEntries(st.fdc.map((f) => [f.id, f.name]));
  const present = d.present_today, rep = S.reports, done = !!d.report_done;
  const cands = rep ? rep.candidates : [];
  const sel = done ? new Set(d.report_sel || []) : S.reportSel;
  const validSel = [...sel].filter((n) => cands.some((x) => x.number === n));
  const rd = st.readiness;
  const tomN = (d.tomorrow_rooms ?? "");
  const afterReport = (tomN === "" ? null : Number(tomN) + validSel.length);
  const nSel = validSel.length;
  const fresh = S.fresh ? " fresh" : ""; S.fresh = false;
  const pickBox = done ? `<div class="card pick${fresh}"><div class="row"><div style="font-size:28px">✅</div><div style="flex:1 1 220px"><b>Choix pris en compte : ${nSel ? nSel + " chambre(s) reportée(s) au lendemain" : "aucun report (tout est fait aujourd'hui)"}</b>
      ${nSel ? `<div class="chips" style="margin-top:6px">${validSel.sort((a, b) => a - b).map((n) => { const x = cands.find((c) => c.number === n); return `<span class="chip dep">${n}${x && x.ls ? "<i>LS</i>" : ""}</span>`; }).join("")}</div>` : ""}
      ${afterReport != null ? `<div class="small muted" style="margin-top:6px">Demain : ${tomN} prévues + ${nSel} reportées = <b>${afterReport}</b> chambres (estimation).</div>` : ""}</div>
      ${ed ? `<div class="row"><button class="btn" data-act="repReset">✎ Changer mon choix</button></div>` : ""}</div></div>` : "";
  const chips = cands.length ? cands.map((x) => `<label class="chip dep"><input type="checkbox" data-change="repsel" data-n="${x.number}" ${sel.has(x.number) ? "checked" : ""} ${ed && !done ? "" : "disabled"}> ${x.number} ${x.ls ? '<span class="tag ls">LS</span>' : ""}</label>`).join("") : '<span class="muted">Aucun départ importé.</span>';
  const manual = `<div class="card"><div class="sh"><span class="stepno">1</span><b>Je choisis moi-même les chambres à reporter</b></div>
    <p class="small muted" style="margin:0 0 10px">Cochez les départs (et LS) que vous voulez laisser à demain, puis cliquez sur « Confirmer ». Jamais une recouche.</p>
    <div class="chips big">${chips}</div>
    <div class="row" style="margin-top:12px"><span><b>${S.reportSel.size}</b> chambre(s) cochée(s)${afterReport != null ? ` → demain : ${tomN} + ${nSel} = <b>${afterReport}</b> (estimation)` : ""}</span>${ed ? `<span class="right"></span>${S.reportSel.size ? `<button class="btn" data-act="repNone">Tout décocher</button>` : ""}<button class="btn p" data-act="repConfirm">✔ Confirmer mon choix${S.reportSel.size ? "" : " (aucun report)"}</button>` : ""}</span></div></div>`;
  let scen = "";
  if (rep && rep.scenarios) {
    const rc = rep.recommended ?? 0, shown = S.allScen ? rep.scenarios : rep.scenarios.filter((x) => x.reported === 0 || Math.abs(x.reported - rc) <= 3);
    scen = `<table class="pickt"><thead><tr><th class="c">Reportées</th><th class="c">Aujourd'hui<br>chambres</th><th class="c">Moy./FDC<br>auj.</th><th class="c">Demain<br>chambres</th><th class="c">Moy./FDC demain<br>(+ marge ${rep.margin})</th><th></th></tr></thead><tbody>${shown.map((s) => `<tr class="${s.reported === rep.recommended ? "sugg" : ""}" ${ed ? `data-act="pickScen" data-r="${s.reported}" tabindex="0" role="button" title="Choisir ${s.reported} report(s)"` : ""}><td class="c"><b>${s.reported}</b> ${s.reported === rep.recommended ? '<span class="tag ok">suggéré</span>' : ""}</td><td class="c num">${s.today_rooms}</td><td class="c num ${!s.fits_strict_today ? "over" : ""}">${s.today_avg}</td><td class="c num">${s.tomorrow_rooms}</td><td class="c num ${s.tomorrow_over_cap ? "over" : ""}">${s.tomorrow_avg_margin}</td><td class="right">${ed ? `<button class="btn sm p" data-act="pickScen" data-r="${s.reported}">Choisir ${s.reported}</button>` : ""}</td></tr>`).join("")}</tbody></table>
    ${rep.scenarios.length > shown.length || S.allScen ? `<div class="row" style="margin-top:8px"><button class="btn sm" data-act="toggleScen">${S.allScen ? "Réduire la liste" : `Voir toutes les lignes (${rep.scenarios.length})`}</button><span class="small muted">${S.allScen ? "" : "Seules les valeurs proches de la suggestion sont affichées."}</span></div>` : ""}
    ${rep.min_required_strict ? `<div class="msg warn" style="margin-top:8px">Mode strict : au moins <b>${rep.min_required_strict}</b> chambre(s) ne peuvent pas être faites aujourd'hui sans dépasser la limite.</div>` : ""}<p class="small muted">${h(rep.note)}</p>`;
  } else scen = `<p class="small muted" style="margin:0">${rep ? h(rep.note || "") : ""} Indiquez les chambres estimées demain (ci-dessus) pour obtenir des propositions.</p>`;
  const propose = `<div class="card"><div class="sh"><span class="stepno">2</span><b>Ou je prends une proposition de l'application</b></div>
    <p class="small" style="margin:0 0 8px">👆 <b>Cliquez sur la ligne de votre choix</b> : elle est enregistrée. La ligne « suggéré » est le meilleur équilibre aujourd'hui / demain.</p>${scen}</div>`;
  const repCard = done ? pickBox : manual + propose;
  return `<h1>Préparation de la répartition</h1><p class="sub">Vérifiez tout, puis cliquez sur « Générer ». Vous pourrez examiner et modifier le résultat avant de valider.</p>
  <h2>Aujourd'hui · ${h(frDate(S.date))}</h2><div class="card"><div class="kpis">
   <div class="kpi"><b>${c.n}</b><span>chambres à répartir</span></div><div class="kpi"><b>${c.dep}</b><span>départs</span></div><div class="kpi"><b>${c.rec}</b><span>recouches</span></div>
   <div class="kpi"><b>${c.tw}</b><span>Twin</span></div><div class="kpi"><b>${c.db}</b><span>Double</span></div><div class="kpi"><b>${c.excl}</b><span>exclues</span></div><div class="kpi"><b>${present.length}</b><span>FDC présentes</span></div></div>
   <p class="small muted" style="margin:10px 0 0">Fichier : ${h(d.import_name || "—")} · ${present.map((i) => h(names[i])).join(", ") || "aucune FDC sélectionnée"}</p></div>
  <h2>Options</h2><div class="card">
   <div class="col"><b>Limite de ${st.settings.cap} unités :</b>
    <label><input type="radio" name="mode" value="1" data-change="strict" ${d.strict ? "checked" : ""} ${ed ? "" : "disabled"}> <b>Strict</b> (jamais au-delà)</label>
    <label><input type="radio" name="mode" value="0" data-change="strict" ${!d.strict ? "checked" : ""} ${ed ? "" : "disabled"}> <b>Flexible</b> (dépassement signalé)</label></div>
   <div class="sep"></div>
   <div class="row"><label><input type="checkbox" data-change="pcon" ${d.pc_on ? "checked" : ""} ${ed ? "" : "disabled"}> <b>PC aujourd'hui</b> (= ${st.settings.pc_units} unités de charge, affiché « + PC »)</label>
    ${d.pc_on ? `<label class="right">Réalisé par : <select data-change="pcfdc" ${ed ? "" : "disabled"}><option value="">Laisser l'application proposer</option>${present.map((i) => `<option value="${i}" ${d.pc_fdc === i ? "selected" : ""}>${h(names[i])}</option>`).join("")}</select></label>` : ""}</div>
   ${d.pc_on ? `<div class="col" style="margin-top:8px">${st.settings.pc_tasks.map((t) => `<label><input type="checkbox" data-change="pctask" data-t="${h(t)}" ${d.pc_tasks.includes(t) ? "checked" : ""} ${ed ? "" : "disabled"}> ${h(t)}</label>`).join("")}</div>` : ""}
   ${present.length ? `<div class="sep"></div><div class="col"><b>Étage prioritaire <span class="muted" style="font-weight:400">(facultatif)</span></b><span class="small muted">L'appli essaie de donner à cette personne des chambres de l'étage choisi. Le nombre de chambres reste équitable et la limite est respectée.</span>
    <div class="fpgrid">${present.map((i) => { const v = (d.floor_pref || {})[i]; return `<label>${h(names[i])} <select data-change="fpref" data-id="${i}" ${ed ? "" : "disabled"}><option value="">Aucun</option>${[1, 2, 3].map((n) => `<option value="${n}" ${v === n ? "selected" : ""}>${n === 1 ? "1er étage" : n + "e étage"}</option>`).join("")}</select></label>`; }).join("")}</div></div>` : ""}
  </div>
  <h2>Demain (estimation, facultatif)</h2><div class="card">
   <div class="row"><label>FDC prévues demain : <b>${d.present_tomorrow.length}</b></label> <button class="btn sm" data-act="go" data-v="team">modifier</button>
    <label class="right">Chambres estimées demain : <input type="number" min="0" max="60" id="fc" value="${tomN}" style="width:80px" data-change="forecast"></label></div>
   <p class="small muted" style="margin:8px 0 0">${S.st.forecast_from_yesterday != null ? `Prévu hier pour aujourd'hui : ${S.st.forecast_from_yesterday} chambres. ` : ""}Ce nombre n'est qu'une estimation : il aide à décider des reports, il ne modifie <b>jamais</b> une répartition existante.</p>
  </div>
  <h2>Reports au lendemain ${done ? '<span class="tag ok">choix pris en compte</span>' : '<span class="tag warn">à choisir</span>'}</h2>${repCard}
  <h2>Vérifications obligatoires</h2><div class="card">
   <label class="row"><input type="checkbox" data-change="bedchk" ${d.bed_checked ? "checked" : ""} ${ed ? "" : "disabled"}> <span><b>Configurations Twin/DBL vérifiées</b> <button class="btn sm" data-act="go" data-v="beds">voir l'étage 1</button></span></label>
   <label class="row" style="margin-top:8px"><input type="checkbox" data-change="exchk" ${d.excl_checked ? "checked" : ""} ${ed ? "" : "disabled"}> <span><b>Chambres exclues vérifiées</b> (${c.excl}) <button class="btn sm" data-act="go" data-v="excl">voir les exclusions</button></span></label></div>
  ${exPending()}
  ${rd.length ? `<div class="msg bad"><b>Avant de générer :</b><ul>${rd.map((p) => `<li>${h(p.msg)}</li>`).join("")}</ul></div>` : `<div class="msg ok">Tout est prêt.</div>`}
  ${ed ? `<div class="stickbar"><button class="btn g big" data-act="generate" ${rd.length ? "disabled" : ""}>GÉNÉRER LA RÉPARTITION</button></div>` : ""}`;
}

/* ------------------------------------------------------------------ 7. Répartition */
function statRow(st, f, name, plan, over) {
  const s = plan.stats[f];
  return `<tr class="${over ? "over" : ""}"><td><b>${h(name)}</b></td><td class="c num"><b>${s.rooms}</b></td><td class="c num hp">${s.twin}</td><td class="c num hp">${s.dbl}</td><td class="c num hp">${s.dep}</td><td class="c num hp">${s.rec}</td><td class="c">${s.pc ? '<span class="tag bad">PC +3</span>' : "—"}</td><td class="c num"><b>${s.units}</b></td><td class="c small">${s.floors.join(" · ")}</td></tr>`;
}
function mvPanel(p, names) {
  const ids = p.fdc_ids;
  if (!S.mv || S.mv.plan !== p.id) S.mv = { plan: p.id, from: ids[0], to: ids[1] !== undefined ? ids[1] : ids[0], sel: new Set() };
  const m = S.mv; if (!ids.includes(m.from)) m.from = ids[0]; if (!ids.includes(m.to)) m.to = ids.find((x) => x !== m.from) || ids[0];
  const mine = p.assign_by_fdc[m.from] || [];
  const nsel = [...m.sel].filter((n) => mine.includes(n));
  const opt = (v) => ids.map((f) => `<option value="${f}" ${v === f ? "selected" : ""}>${h(names[f])} (${p.assign_by_fdc[f].length})</option>`).join("");
  return `<div class="card" id="mvpanel"><h2 style="margin-top:0">↔ Déplacer des chambres d'une personne à une autre</h2>
   <p class="small muted" style="margin:0 0 10px">Choisissez qui donne, qui reçoit, cochez les chambres, puis touchez « Déplacer ». Les charges et les contrôles se recalculent tout de suite. Rien n'est définitif avant « Valider ».</p>
   <div class="row"><label>De <select data-change="mvfrom">${opt(m.from)}</select></label><label>Vers <select data-change="mvto">${opt(m.to)}</select></label></div>
   <div class="chips" style="margin-top:10px">${mine.map((n) => `<label class="chip ${p.cats[n] === "DEP" ? "dep" : "rec"}"><input type="checkbox" data-change="mvsel" data-n="${n}" ${m.sel.has(n) ? "checked" : ""}> ${n}${p.beds[n] === "TWIN" ? "<i>T</i>" : ""}${p.ls[n] ? "<i>LS</i>" : ""}</label>`).join("") || '<span class="muted">Aucune chambre.</span>'}</div>
   <div class="row" style="margin-top:10px"><button class="btn p" data-act="mvDo" ${nsel.length && m.from !== m.to ? "" : "disabled"}>Déplacer ${nsel.length || ""} chambre${nsel.length > 1 ? "s" : ""} → ${h(names[m.to])}</button>${m.from === m.to ? '<span class="small muted">Choisissez deux personnes différentes.</span>' : ""}</div></div>`;
}
function vResult() {
  const st = S.st, plan = st.plan, val = st.validated_plan, ed = st.editable;
  const p = plan || val;
  if (!p) return `<h1>Répartition</h1><div class="card"><p>Aucune répartition pour cette journée.</p><button class="btn p" data-act="go" data-v="prep">Aller à la préparation</button></div>`;
  const isProp = p.status === "proposal", names = p.fdc_names, cap = p.opts.cap;
  const tot = { rooms: 0, tw: 0, db: 0, dep: 0, rec: 0, u: 0 };
  p.fdc_ids.forEach((f) => { const s = p.stats[f]; tot.rooms += s.rooms; tot.tw += s.twin; tot.db += s.dbl; tot.dep += s.dep; tot.rec += s.rec; tot.u += s.units; });
  const rows = p.fdc_ids.map((f) => statRow(st, String(f), names[f], p, p.stats[f].units > cap)).join("");
  const chip = (n, f) => `<span class="chip ${p.cats[n] === "DEP" ? "dep" : "rec"} ${p.locks[n] ? "lock" : ""}" ${isProp ? `data-act="roomMenu" data-n="${n}" data-f="${f}"` : ""}>${n}${p.beds[n] === "TWIN" ? "<i>T</i>" : ""}${p.ls[n] ? "<i>LS</i>" : ""}</span>`;
  const lists = '<div class="plist">' + p.fdc_ids.map((f) => `<div class="card"><div class="row"><b>${h(names[f])}</b> <span class="tag">${p.stats[f].rooms} chambres${p.stats[f].pc ? " + PC" : ""}</span>${(p.opts.floor_pref || {})[f] ? `<span class="tag">étage prioritaire : ${p.opts.floor_pref[f]}</span>` : ""}<span class="small muted">${p.stats[f].dep} DEP · ${p.stats[f].rec} REC · ${p.stats[f].twin} Twin</span></div>
    <div class="ctl-row"><a class="btn sm" target="_blank" href="/api/pdf?id=${p.id}&fdc=${f}" title="Voir la feuille de cette personne">🖨 Aperçu de la feuille</a><label class="small">Feuille <select class="mini" data-change="fdclang" data-id="${f}" ${S.st.day.finished_at ? "disabled" : ""}><option value="fr" ${p.langs[f] !== "en" ? "selected" : ""}>Français</option><option value="en" ${p.langs[f] === "en" ? "selected" : ""}>English</option></select></label>
    <label class="small">Passe n° <input class="mini" type="text" value="${h(p.passe[f] || "")}" data-change="passe" data-f="${f}" ${isProp ? "" : "disabled"}></label></div>
    <div class="load ${p.stats[f].units > cap ? "over" : ""}" title="Charge (unités)"><span class="lb"><i style="width:${Math.min(100, Math.round(p.stats[f].units / cap * 100))}%"></i></span><span class="ln">${p.stats[f].units}/${cap}</span></div>
    ${p.assign_by_fdc[f].length ? [...new Set(p.assign_by_fdc[f].map(floorOf))].sort((a, b) => a - b).map((fl) => { const rs = p.assign_by_fdc[f].filter((n) => floorOf(n) === fl); return `<div class="flg"><div class="fl">Étage ${fl} · ${rs.length}</div><div class="chips">${rs.map((n) => chip(n, f)).join("")}</div></div>`; }).join("") : '<div class="chips" style="margin-top:8px"><span class="muted">Aucune chambre</span></div>'}
    <details class="todo-box" ${(p.todo || {})[f] ? "open" : ""}><summary><b>✏️ Tâches à effectuer</b><span class="todo-n" data-todon="${f}">${((p.todo || {})[f] || "").split("\n").filter((l) => l.trim()).length}/12</span></summary><label class="small todo-l"><span class="muted">(imprimées dans le cadre de la feuille — laissez vide pour écrire à la main)</span><textarea class="todo" rows="3" data-change="todo" data-f="${f}" placeholder="Une tâche par ligne. Ex. : Couloir étage 2 à aspirer" ${S.st.day.finished_at ? "disabled" : ""}>${h((p.todo || {})[f] || "")}</textarea></label>
    ${S.st.day.finished_at ? "" : `<div class="todo-q">${(S.st.settings.todo_sugg || []).map((t) => `<button class="qchip" data-act="todoAdd" data-f="${f}" data-t="${h(t)}">+ ${h(t)}</button>`).join("")}${p.fdc_ids.length > 1 ? `<button class="qchip all" data-act="todoAll" data-f="${f}">⧉ Copier chez tous</button>` : ""}</div>`}</details>
    ${p.stats[f].pc ? `<p class="small" style="margin:8px 0 0"><b>PC :</b> ${p.pc_tasks.length ? h(p.pc_tasks.join(" · ")) : "à effectuer (aucune tâche précisée)"}</p>` : ""}</div>`).join("") + "</div>";
  const projTom = p.forecast.rooms != null ? `<div class="card"><b>Demain (estimation, non contraignante)</b><p style="margin:6px 0 0">${p.forecast.rooms} prévues + ${p.reported.length} reportée(s) = <b>${p.forecast.rooms + p.reported.length}</b> chambres pour ${p.forecast.fdc.length} FDC${p.forecast.fdc.length ? ` (≈ ${((p.forecast.rooms + p.reported.length) / p.forecast.fdc.length).toFixed(1)} chambres par personne)` : ""}.</p></div>` : (p.reported.length ? `<div class="card"><b>Demain :</b> ${p.reported.length} chambre(s) reportée(s) s'ajouteront au travail prévu.</div>` : "");
  return `<h1>Répartition ${isProp ? "· proposition" : "· validée"} <span class="tag ${isProp ? "warn" : "ok"}">version ${p.version}</span></h1>
  <p class="sub">${isProp ? "Examinez, puis déplacez des chambres si besoin (cadre « Déplacer des chambres » ci-dessous, ou clic sur un numéro) avant de valider. Rien n'est définitif avant la validation." : "Répartition validée le " + h(p.validated_at || "") + ". Elle est figée."}</p>
  ${p.errors.length ? `<div class="msg bad"><b>À corriger avant validation :</b><ul>${p.errors.map((e) => `<li>${h(e)}</li>`).join("")}</ul></div>` : ""}
  ${p.warnings.length ? `<div class="msg warn"><b>Avertissements :</b><ul>${p.warnings.map((e) => `<li>${h(e)}</li>`).join("")}</ul></div>` : ""}
  <div class="card"><table><thead><tr><th>FDC</th><th class="c">Chambres</th><th class="c">Twin</th><th class="c">DBL</th><th class="c">Départs</th><th class="c">Recouches</th><th class="c">PC</th><th class="c">Charge équiv.</th><th class="c">Étages</th></tr></thead><tbody>${rows}
   <tr style="background:var(--soft)"><td><b>Total</b></td><td class="c num"><b>${tot.rooms}</b></td><td class="c num hp">${tot.tw}</td><td class="c num hp">${tot.db}</td><td class="c num hp">${tot.dep}</td><td class="c num hp">${tot.rec}</td><td></td><td class="c num"><b>${tot.u}</b></td><td></td></tr></tbody></table>
   <p class="small muted" style="margin:8px 0 0">Une Twin = 1 chambre. Le PC compte ${S.st.settings.pc_units} unités de charge (jamais affiché comme des chambres sur la feuille). Limite : ${cap} unités (${p.opts.strict ? "strict" : "flexible"}).</p></div>
  ${p.unassigned.length ? `<div class="msg bad"><b>Chambres non attribuées (${p.unassigned.length}) :</b> <div class="chips" style="margin-top:6px">${p.unassigned.map((n) => `<span class="chip ${p.cats[n] === "DEP" ? "dep" : "rec"}" ${isProp ? `data-act="unMenu" data-n="${n}"` : ""}>${n}${p.ls[n] ? "<i>LS</i>" : ""}</span>`).join("")}</div><p class="small" style="margin:6px 0 0">${getMode() === "simple" ? "Ce sont des recouches (client présent) : elles ne peuvent pas être reportées. Repassez en « Flexible », ou touchez un numéro pour l'attribuer à quelqu'un." : "Cliquez sur un numéro : reporter au lendemain, ou attribuer à quelqu'un."}</p></div>` : ""}
  ${p.opts.pc_on && isProp ? `<div class="card row"><b>PC réalisé par :</b> <select data-change="planpc">${p.fdc_ids.map((f) => `<option value="${f}" ${p.pc_fdc === f ? "selected" : ""}>${h(names[f])}</option>`).join("")}</select><span class="small muted">Le recalcul des charges est immédiat.</span></div>` : ""}
  ${isProp ? mvPanel(p, names) : ""}
  <h2>Détail par femme de chambre</h2>${lists}
  <h2>Chambres reportées au lendemain (${p.reported.length})</h2>
  <div class="card">${p.reported.length ? `<div class="chips">${p.reported.map((n) => `<span class="chip dep" ${isProp ? `data-act="repMenu" data-n="${n}"` : ""}>${n} ${p.ls[n] ? '<i>LS</i>' : ""} <small class="muted">${p.beds[n]}</small></span>`).join("")}</div>` : '<span class="muted">Aucune</span>'}${p.excluded.length ? `<div class="sep"></div><div class="small muted">Exclues (non comptées) :</div><div class="chips" style="margin-top:6px">${p.excluded.map((n) => `<span class="room ex mini">${n}</span>`).join("")}</div>` : ""}</div>
  ${projTom}
  <div class="actions">
   ${isProp ? `<div class="row"><button class="btn" data-act="rebalance">⚖ Rééquilibrer (garde mes déplacements)</button><button class="btn" data-act="regen">🎲 Nouveau tirage (efface mes déplacements)</button><button class="btn d" data-act="discard">Abandonner cette proposition</button></div><div class="stickbar"><button class="btn g big" data-act="validate" ${p.errors.length ? "disabled" : ""}>VALIDER LA RÉPARTITION</button></div>` :
   `<div class="row"><a class="btn p" target="_blank" href="/api/pdf?id=${p.id}&fdc=all">🖨 Imprimer / voir toutes les feuilles (PDF)</a><a class="btn" href="/api/pdf?id=${p.id}&fdc=all&dl=1">⬇ Télécharger le PDF</a>${S.st.day.finished_at ? "" : `<button class="btn" data-act="newVersion">✎ Modifier (nouvelle version)</button>`}</div>${S.st.day.finished_at ? "" : `<div class="stickbar"><button class="btn g big" data-act="finish">✔ TERMINER LA JOURNÉE</button></div>`}`}</div>`;
}

/* ------------------------------------------------------------------ 8. Feuilles & historique */
function vSheets() {
  const st = S.st, v = st.validated_plan;
  const days = S.days || [];
  const cur = v ? `<div class="card"><h2 style="margin-top:0">Journée du ${h(frDate(S.date))} · version ${v.version} validée</h2>
   <div class="row"><a class="btn p" target="_blank" href="/api/pdf?id=${v.id}&fdc=all">🖨 Toutes les feuilles</a><a class="btn" href="/api/pdf?id=${v.id}&fdc=all&dl=1">⬇ PDF (toutes)</a>${st.day.sheets_at ? '<span class="tag ok">feuilles ouvertes ✓</span>' : '<span class="tag warn">feuilles pas encore ouvertes</span>'}</div>
   <div class="sep"></div><div class="row">${v.fdc_ids.map((f) => `<a class="btn sm" target="_blank" href="/api/pdf?id=${v.id}&fdc=${f}">${h(v.fdc_names[f])}</a><a class="btn sm" href="/api/pdf?id=${v.id}&fdc=${f}&dl=1" title="Télécharger">⬇</a>`).join(" ")}</div>
   ${st.day.finished_at ? `<div class="msg info" style="margin-top:12px">✔ Journée terminée et archivée.</div>` : `<div class="sep"></div><div class="row"><span class="small muted" style="flex:1 1 240px">Quand vous avez imprimé ou téléchargé les feuilles, cliquez sur « Terminer » : la journée est archivée et vous repartez de zéro.</span><div class="stickbar"><button class="btn g big" data-act="finish">✔ TERMINER LA JOURNÉE</button></div></div>`}</div>` :
   `<div class="msg info">Les feuilles sont disponibles une fois la répartition <b>validée</b>.${st.plan ? ` <a href="#" data-act="go" data-v="result">Aller valider</a>` : ""}</div>`;
  return `<h1>Feuilles & historique</h1><p class="sub">Feuilles A4 portrait. Touchez « Imprimer » dans l'aperçu (imprimante Wi‑Fi ou « Enregistrer au format PDF »), « Enregistrer » pour garder le PDF, ou « Partager » pour l'envoyer.</p>${cur}
  <h2>🕘 Historique des choix de reports · ${h(S.date)}</h2><div class="card"><p class="small muted" style="margin-top:0">Chaque fois que vous confirmez un choix de reports, il est enregistré ici. « Recharger » le remet en place (si la journée n'est pas validée).</p>
  ${(S.repHist || []).length ? `<table><thead><tr><th>Heure</th><th>Choix</th><th></th></tr></thead><tbody>${S.repHist.map((x, i) => `<tr><td class="small">${h(x.ts.replace("T", " ").slice(0, 19))}</td><td>${x.rooms.length ? x.rooms.map((n) => `<span class="chip dep">${n}</span>`).join(" ") : '<span class="muted">aucun report</span>'}${x.done ? "" : ' <span class="tag warn">annulé</span>'}</td><td class="right">${x.done && S.st.editable ? `<button class="btn sm" data-act="repLoad" data-i="${i}">Recharger ce choix</button>` : ""}</td></tr>`).join("")}</tbody></table>` : '<span class="muted">Aucun choix enregistré pour cette journée.</span>'}</div>
  <h2>📦 Journées terminées (archives)</h2><div class="card"><p class="small muted" style="margin-top:0">Chaque journée terminée est sauvegardée telle quelle : répartition, équipe, exclusions, reports. Cliquez pour la revoir.</p>
  <table><thead><tr><th>Date</th><th class="c">FDC</th><th class="c">Chambres</th><th class="c">Reportées</th><th class="c">Feuilles</th><th></th></tr></thead><tbody>
  ${S.archives.map((a) => `<tr><td><b>${h(a.date)}</b><div class="small muted">terminée ${h(String(a.created).replace("T", " ").slice(0, 16))}</div></td><td class="c">${a.fdc}</td><td class="c">${a.rooms}</td><td class="c">${a.reported}</td><td class="c">${a.sheets_opened ? "✓" : "—"}</td><td class="right"><button class="btn sm p" data-act="viewArch" data-id="${a.id}">Revoir</button>${a.plan_id ? ` <a class="btn sm" target="_blank" href="/api/pdf?id=${a.plan_id}&fdc=all">PDF</a>` : ""}</td></tr>`).join("") || '<tr><td colspan="6" class="muted">Aucune journée terminée pour l\'instant.</td></tr>'}</tbody></table></div>
  <h2>Anciennes journées</h2><div class="card"><table><thead><tr><th>Date</th><th>Chambres</th><th>État</th><th></th></tr></thead><tbody>
  ${days.map((d) => `<tr><td><b>${h(d.date)}</b></td><td>${d.rooms}</td><td>${d.validated ? `<span class="tag ok">validée v${d.version}</span>` : d.proposal ? '<span class="tag warn">proposition</span>' : '<span class="tag">brouillon</span>'}</td>
   <td class="right">${d.plan_id ? `<button class="btn sm" data-act="openDay" data-d="${d.date}">Consulter</button>` : `<button class="btn sm" data-act="openDay" data-d="${d.date}">Ouvrir</button>`}${d.validated ? ` <a class="btn sm" target="_blank" href="/api/pdf?id=${d.plan_id}&fdc=all">PDF</a>` : ""}</td></tr>`).join("") || '<tr><td colspan="4" class="muted">Aucune journée enregistrée.</td></tr>'}</tbody></table></div>`;
}

/* ------------------------------------------------------------------ Paramètres (zone séparée) */
const PREF_DEF = { theme: "auto", layout: "auto", text: "m", room: "m", density: "normal", motion: "on", speed: "normal", a_page: "on", a_hover: "on", a_press: "on", a_pop: "on", a_dialog: "on", a_collapse: "on", tips: "on", contrast: "normal", touch: "off" };
const THEMES = [["auto", "🌓", "Auto", ["#f3f6fb", "#0e1520", "#3b73d9"]], ["light", "☀️", "Clair", ["#f3f6fb", "#ffffff", "#1f3a5f"]], ["dark", "🌙", "Sombre", ["#0e1520", "#162131", "#3b73d9"]],
  ["midnight", "🌌", "Minuit", ["#05070b", "#0d1219", "#3a6df0"]], ["ocean", "🌊", "Océan", ["#eaf5f8", "#ffffff", "#0a6a82"]], ["forest", "🌿", "Forêt", ["#0b1410", "#13201a", "#238059"]],
  ["sunset", "🌅", "Abricot", ["#fbf4ec", "#fffdf9", "#b04f18"]], ["lavender", "💜", "Lavande", ["#f4f2fb", "#ffffff", "#5a3db2"]], ["cafe", "☕", "Café", ["#16100c", "#221913", "#a65a18"]]];
function prefs() { try { return Object.assign({}, PREF_DEF, JSON.parse(localStorage.getItem("fdc-prefs") || "{}")); } catch (e) { return Object.assign({}, PREF_DEF); } }
function setPref(k, v) { const p = prefs(); p[k] = v; try { localStorage.setItem("fdc-prefs", JSON.stringify(p)); } catch (e) { /* non mémorisé */ } applyPrefs(); }
function applyPrefs() {
  const p = prefs(), de = document.documentElement, b = document.body;
  p.theme === "auto" ? de.removeAttribute("data-theme") : de.setAttribute("data-theme", p.theme);
  de.dataset.text = p.text; de.dataset.room = p.room; de.dataset.density = p.density; de.dataset.motion = p.motion; de.dataset.speed = p.speed; de.dataset.tips = p.tips; de.dataset.contrast = p.contrast; de.dataset.touch = p.touch;
  // interrupteur général « Désactivées » : tout est coupé, y compris les effets de survol et d'appui
  ["page", "hover", "press", "pop", "dialog", "collapse"].forEach((k) => de.setAttribute("data-a-" + k, p.motion === "off" ? "off" : p["a_" + k]));
  const w = window.innerWidth;
  const mob = p.layout === "mobile", pc = p.layout === "pc";
  b.classList.toggle("l-tablet", mob || (!pc && w <= 980));
  b.classList.toggle("l-phone", mob || (!pc && w <= 640));
  b.classList.toggle("l-forced", mob && w > 560);
  const x = THEMES.find((q) => q[0] === p.theme) || THEMES[0]; const tb = document.getElementById("theme"); if (tb) tb.innerHTML = `<span>${x[1]}</span> <span class="tn">${x[2]}</span><span class="cv" aria-hidden="true">▾</span>`;
  try { const side = getComputedStyle(de).getPropertyValue("--side1").trim(); const mt = document.querySelector('meta[name="theme-color"]'); if (mt && side) mt.setAttribute("content", side); } catch (e) { /* ignoré */ }
}
function seg(k, opts) { const cur = prefs()[k]; return `<div class="seg" role="group">${opts.map(([v, l]) => `<button data-act="pref" data-k="${k}" data-v="${v}" class="${cur === v ? "on" : ""}">${l}</button>`).join("")}</div>`; }
function vSettings() {
  const s = S.st.settings, bk = S.bk || [], au = S.audit || [];
  const tabs = [["appearance", "🎨 Apparence"], ["anim", "✨ Animations"], ["rules", "📐 Règles"], ["backups", "💾 Sauvegardes"], ["data", "🗄 Données"], ["journal", "📜 Journal"]];
  let body = "";
  if (S.setTab === "appearance") body = `<div class="card">
    <div class="opt"><div class="lab"><b>Langue de l'application</b><span>Langue de tous les menus, boutons et messages. Les feuilles imprimées gardent la langue choisie pour chaque personne (écran Équipe).</span></div><div class="seg" role="group">${FDCI18N.LANGS.map(([k, l]) => `<button data-act="uiLang" data-l="${k}" class="${FDCI18N.lang === k ? "on" : ""}">${l}</button>`).join("")}</div></div>
    <div class="opt col1"><div class="lab"><b>Thème</b><span>Auto suit le thème de l'appareil. Vous pouvez aussi changer de thème avec le bouton en bas du menu.</span></div><div class="thgrid">${themeItems(prefs().theme)}</div></div>
    <div class="opt"><div class="lab"><b>Nouveautés</b><span>La liste de ce qui a changé à chaque mise à jour.</span></div><button class="btn" data-act="news">✨ Voir les nouveautés</button></div>
    <div class="opt"><div class="lab"><b>Affichage</b><span>« Automatique » s'adapte à la taille de la fenêtre. « Ordinateur » force la grande mise en page, « Mobile » force la petite (menu ☰, colonne étroite).</span></div>${seg("layout", [["auto", "↔ Automatique"], ["pc", "🖥 Ordinateur"], ["mobile", "📱 Mobile"]])}</div>
    <div class="opt"><div class="lab"><b>Taille du texte</b></div>${seg("text", [["s", "Petit"], ["m", "Normal"], ["l", "Grand"]])}</div>
    <div class="opt"><div class="lab"><b>Taille des numéros de chambre</b><span>Les pastilles sur lesquelles vous cliquez.</span></div>${seg("room", [["s", "Petites"], ["m", "Moyennes"], ["l", "Grandes"]])}</div>
    <div class="opt"><div class="lab"><b>Densité</b><span>« Compact » réduit les espaces pour voir plus de lignes.</span></div>${seg("density", [["normal", "Confortable"], ["compact", "Compact"]])}</div>
    <div class="opt"><div class="lab"><b>Aides sous les titres</b><span>Les phrases d'explication en gris.</span></div>${seg("tips", [["on", "Afficher"], ["off", "Masquer"]])}</div>
    <div class="opt"><div class="lab"><b>Contraste</b><span>« Renforcé » : bordures et textes gris plus marqués.</span></div>${seg("contrast", [["normal", "Normal"], ["high", "Renforcé"]])}</div>
    <div class="opt"><div class="lab"><b>Boutons tactiles</b><span>Boutons plus hauts, faciles à toucher sur tablette / téléphone.</span></div>${seg("touch", [["off", "Normaux"], ["on", "Grands"]])}</div>
    <p class="small muted" style="margin:10px 0 0">Ces choix sont propres à cet appareil et s'appliquent immédiatement.</p></div>`;
  else if (S.setTab === "anim") body = `<div class="card">
    <div class="opt"><div class="lab"><b>Toutes les animations</b><span>Interrupteur général : « Désactivées » coupe tout ci-dessous.</span></div>${seg("motion", [["on", "✨ Activées"], ["off", "Désactivées"]])}</div>
    <div class="opt"><div class="lab"><b>Vitesse</b></div>${seg("speed", [["fast", "Rapide"], ["normal", "Normale"], ["slow", "Lente"]])}</div>
    <div class="anim-list${prefs().motion === "off" ? " dis" : ""}">${[["a_page", "Changement d'écran", "Le nouvel écran apparaît en glissant doucement."], ["a_hover", "Survol", "Cartes, boutons, menu et numéros se soulèvent sous la souris."], ["a_press", "Appui sur un bouton", "Petit effet d'enfoncement quand vous cliquez."], ["a_pop", "Sélection d'un numéro / message", "Le numéro cliqué « pulse » ; les messages glissent en bas."], ["a_dialog", "Fenêtres de confirmation", "Elles s'ouvrent avec un léger zoom."], ["a_collapse", "Choix des reports pris en compte", "L'encadré vert descend avec un effet de halo."]].map(([k, t, d]) => `<div class="opt"><div class="lab"><b>${t}</b><span>${d}</span></div>${seg(k, [["on", "Oui"], ["off", "Non"]])}</div>`).join("")}</div>
    <div class="opt"><div class="lab"><b>Essayer</b><span>Pour voir l'effet des réglages.</span></div><div class="row"><div class="room dbl" data-act="demoPop" style="cursor:pointer">101</div><button class="btn" data-act="demoToast">Afficher un message</button><button class="btn" data-act="demoDlg">Ouvrir une fenêtre</button></div></div></div>`;
  else if (S.setTab === "rules") body = `<div class="card"><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(240px,1fr))">
   <label>Limite d'unités par FDC<br><input type="number" id="s_cap" value="${s.cap}" min="5" max="30"></label>
   <label>Marge de sécurité demain (%)<br><input type="number" id="s_mp" value="${s.margin_pct}" min="0" max="100"></label>
   <label>Marge minimale (chambres)<br><input type="number" id="s_mm" value="${s.margin_min}" min="0"></label>
   <label>Numéro de passe<br><select id="s_pm"><option value="manual" ${s.passe_mode === "manual" ? "selected" : ""}>À écrire à la main (vide)</option><option value="sequence" ${s.passe_mode === "sequence" ? "selected" : ""}>Numéroté 1, 2, 3… automatiquement</option></select></label>
   <label>Mode par défaut d'une nouvelle journée<br><select id="s_ds"><option value="1" ${s.default_strict ? "selected" : ""}>Strict (jamais au-delà de la limite)</option><option value="0" ${!s.default_strict ? "selected" : ""}>Flexible (dépassement signalé)</option></select></label>
   <label>Nom de l'hôtel (en-tête des feuilles)<br><input type="text" id="s_h" value="${h(s.hotel)}" style="width:100%"></label></div>
   <div class="opt" style="margin-top:12px"><div class="lab"><b>Twin / DBL aussi sur les étages 2 et 3</b><span>Désactivé par défaut : les étages 2 et 3 sont toujours DBL. Activez-le si la configuration change : ces étages deviennent modifiables (et à confirmer) comme le 1er. En le désactivant, ils repassent tous en DBL.</span></div><label><input type="checkbox" id="s_f23" ${s.floors23_edit ? "checked" : ""}> Activé</label></div>
   <p class="small muted">Poids des chambres : toutes les chambres valent 1 unité (DBL, Twin, HAN, DSCZ). PC = ${s.pc_units} unités (règle fixe).</p>
   <label>Tâches du PC (une par ligne)<br><textarea id="s_pc">${h(s.pc_tasks.join("\n"))}</textarea></label>
   <label style="margin-top:12px">Suggestions pour « Tâches à effectuer » (une par ligne)<br><textarea id="s_ts" rows="5">${h((s.todo_sugg || []).join("\n"))}</textarea></label>
   <p class="small muted" style="margin:4px 0 0">Elles apparaissent sous chaque zone « Tâches à effectuer » sous forme de boutons « + … » : un toucher ajoute la ligne sur la feuille. Exemple : « Changer les rideaux de la 210 ». 12 suggestions au maximum.</p>
   <div style="margin-top:10px"><button class="btn p" data-act="saveRules">Enregistrer les règles</button></div></div>`;
  else if (S.setTab === "backups") body = `<div class="card"><div class="opt"><div class="lab"><b>Sauvegarde automatique à l'ouverture</b><span>En plus de celle faite à chaque validation et à chaque « Terminer ».</span></div>${`<label><input type="checkbox" id="s_bs" ${s.backup_on_start ? "checked" : ""} data-change="bkopt"> Activée</label>`}</div>
   <div class="opt"><div class="lab"><b>Sauvegardes automatiques conservées</b><span>Les plus anciennes sont supprimées au-delà.</span></div><input type="number" id="s_kb" min="5" max="500" value="${s.keep_backups}" style="width:90px" data-change="bkopt"></div>
   <p class="small muted">Les sauvegardes sont gardées dans la mémoire de l'application, sur cet appareil. Pour une protection en plus (appareil perdu, application désinstallée), <b>exportez un fichier</b> et gardez-le dans Drive, par e-mail ou sur un ordinateur.</p>
   <div class="row"><button class="btn p" data-act="backup">Sauvegarder maintenant</button><button class="btn" data-act="loadBk">Afficher la liste</button></div>
   <div class="row" style="margin-top:8px"><button class="btn" data-act="exportAll">⬇ Exporter toutes les données (fichier)</button><label class="btn" style="cursor:pointer">⬆ Importer un fichier exporté<input type="file" id="bkfile" accept=".json,application/json" hidden></label></div>
   ${bk.length ? `<table style="margin-top:10px"><thead><tr><th>Fichier</th><th>Date</th><th>Taille</th><th></th></tr></thead><tbody>${bk.map((b) => `<tr><td class="small">${h(b.name)}</td><td>${h(b.mtime.replace("T", " "))}</td><td>${Math.round(b.size / 1024)} Ko</td><td><button class="btn sm d" data-act="restore" data-n="${h(b.name)}">Restaurer</button></td></tr>`).join("")}</tbody></table>` : ""}</div>`;
  else if (S.setTab === "data") body = `<div class="card"><h2 style="margin-top:0">Où sont mes données ?</h2><p class="small" style="margin:0">Dans la mémoire de cet appareil (application installée). Rien n'est envoyé sur Internet ; l'application marche sans réseau.</p><p class="small muted">Journées terminées archivées : ${S.archives.length} · Version ${h(s.version)} · Protection contre l'effacement automatique : ${window.FDC.app.persistent ? "activée ✓" : "non confirmée (pensez à exporter un fichier de temps en temps)"}</p>${window.__installEvt ? '<div class="row" style="margin-top:8px"><button class="btn p" data-act="installApp">📲 Installer l\'application sur l\'écran d\'accueil</button></div>' : ""}</div>
   <div class="card danger"><h2 style="margin-top:0">⚠ Zone dangereuse : vider la base de données</h2><p class="small">Pour repartir d'une application propre. Une sauvegarde de sécurité est faite juste avant (sauf si vous demandez de tout effacer).</p>
   <label style="display:flex;gap:8px;align-items:flex-start;margin:6px 0"><input type="radio" name="rscope" value="days" checked> <span><b>Effacer les journées</b> : imports, répartitions, archives, reports. <span class="muted">On garde l'équipe, la configuration Twin/DBL et les paramètres.</span></span></label>
   <label style="display:flex;gap:8px;align-items:flex-start;margin:6px 0"><input type="radio" name="rscope" value="all"> <span><b>Tout effacer</b> : y compris l'équipe, la configuration Twin/DBL, les paramètres et le journal.</span></label>
   <label style="display:flex;gap:8px;align-items:center;margin:10px 0 12px"><input type="checkbox" id="r_bk"> Supprimer aussi toutes les sauvegardes (plus de retour possible)</label>
   <button class="btn d solid" data-act="resetAsk">Supprimer la base de données…</button></div>`;
  else body = `<div class="card"><button class="btn" data-act="loadAudit">${au.length ? "Actualiser" : "Afficher"} le journal</button>
   ${au.length ? `<div style="max-height:60vh;overflow:auto;margin-top:10px"><table><thead><tr><th>Date</th><th>Action</th><th>Détail</th></tr></thead><tbody>${au.map((a) => `<tr><td class="small">${h(a.ts.replace("T", " "))}</td><td class="small"><b>${h(a.action)}</b></td><td class="small">${h(a.detail)}</td></tr>`).join("")}</tbody></table></div>` : ""}</div>`;
  return `<h1>⚙ Paramètres de l'application</h1><p class="sub">Réglages de l'application elle-même (apparence, règles, sauvegardes, données). Ils sont séparés du parcours de travail du menu.</p>
  <div class="tabs">${tabs.map(([k, l]) => `<button data-act="setTab" data-k="${k}" class="${S.setTab === k ? "on" : ""}">${l}</button>`).join("")}</div>${body}`;
}

/* ------------------------------------------------------------------ Archive (lecture seule) */
function vArchive() {
  const a = S.arch;
  if (!a) return `<h1>Archive</h1><div class="card"><p>Archive introuvable.</p><button class="btn" data-act="go" data-v="sheets">Retour</button></div>`;
  const p = a.plan, names = p ? p.fdc_names : {};
  const rows = p ? p.fdc_ids.map((f) => `<div class="card"><div class="row"><b>${h(names[f])}</b> <span class="tag">${p.stats[f].rooms} chambres${p.stats[f].pc ? " + PC" : ""}</span><span class="small muted">${p.stats[f].dep} DEP · ${p.stats[f].rec} REC · ${p.stats[f].twin} Twin${p.passe && p.passe[f] ? " · passe " + h(p.passe[f]) : ""}</span></div>
    <div class="todo-box"><label class="small todo-l"><span class="todo-h"><b>Tâches à effectuer</b><span class="todo-n" data-todon="${f}">${((p.todo || {})[f] || "").split("\n").filter((l) => l.trim()).length}/12</span></span><span class="muted">(imprimées dans le cadre de la feuille — laissez vide pour écrire à la main)</span><textarea class="todo" rows="2" data-change="todo" data-f="${f}" placeholder="Une tâche par ligne. Ex. : Couloir étage 2 à aspirer" ${S.st.day.finished_at ? "disabled" : ""}>${h((p.todo || {})[f] || "")}</textarea></label>
    ${S.st.day.finished_at ? "" : `<div class="todo-q">${["Aspirer le couloir", "Descendre le linge sale", "Vérifier le mini-bar", "Réapprovisionner le chariot"].map((t) => `<button class="qchip" data-act="todoAdd" data-f="${f}" data-t="${h(t)}">+ ${h(t)}</button>`).join("")}${p.fdc_ids.length > 1 ? `<button class="qchip all" data-act="todoAll" data-f="${f}">⧉ Copier chez tous</button>` : ""}</div>`}</div>
    <div class="chips" style="margin-top:8px">${p.assign_by_fdc[f].map((n) => `<span class="chip ${p.cats[n] === "DEP" ? "dep" : "rec"}">${n}${p.beds[n] === "TWIN" ? "<i>T</i>" : ""}${p.ls[n] ? "<i>LS</i>" : ""}</span>`).join("")}</div></div>`).join("") : "";
  const exc = Object.keys(a.exclusions || {});
  return `<button class="btn back" data-act="go" data-v="sheets">← Retour aux archives</button>
  <h1>${h(frDate(a.date))} <span class="tag ok">archivée</span></h1><p class="sub">Lecture seule : ceci est la photo de la journée au moment où vous avez cliqué sur « Terminer ».</p>
  ${p ? `<div class="kpis"><div class="kpi"><b>${p.fdc_ids.length}</b><span>FDC</span></div><div class="kpi"><b>${a.day_rooms.length - exc.length}</b><span>chambres</span></div><div class="kpi"><b>${p.reported.length}</b><span>reportées</span></div><div class="kpi"><b>${exc.length}</b><span>exclues</span></div><div class="kpi"><b>v${p.version}</b><span>version validée</span></div></div>
  <div class="row" style="margin:12px 0"><a class="btn p" target="_blank" href="/api/pdf?id=${a.plan_id || p.id}&fdc=all">🖨 Feuilles (PDF)</a><a class="btn" href="/api/pdf?id=${a.plan_id || p.id}&fdc=all&dl=1">⬇ Télécharger</a>${a.sheets_opened ? '<span class="tag ok">feuilles ouvertes ✓</span>' : ""}</div>
  <h2>Détail par femme de chambre</h2>${rows}
  <h2>Chambres reportées au lendemain (${p.reported.length})</h2><div class="card">${p.reported.length ? `<div class="chips">${p.reported.map((n) => `<span class="chip dep">${n}${p.ls[n] ? "<i>LS</i>" : ""}</span>`).join("")}</div>` : '<span class="muted">Aucune</span>'}${exc.length ? `<div class="sep"></div><span class="small muted">Exclues : ${exc.join(", ")}</span>` : ""}</div>` : '<div class="msg warn">Pas de répartition dans cette archive.</div>'}
  <div class="row" style="margin-top:10px"><button class="btn" data-act="openDay" data-d="${h(a.date)}">Ouvrir cette journée dans l'application</button></div>`;
}

/* ------------------------------------------------------------------ fenêtre de dialogue */
function modal({ title, html, ok = "Valider", okCls = "p", cancel = "Annuler", validate, collect }) {
  return new Promise((resolve) => {
    const ov = document.createElement("div"); ov.className = "ov";
    ov.innerHTML = `<div class="dlg" role="dialog" aria-modal="true"><h2 style="margin-top:0">${title}</h2><div class="dlgbody">${html}</div><div class="row dlgbtn">${cancel ? `<button class="btn" data-m="no">${h(cancel)}</button>` : ""}<button class="btn ${okCls}" data-m="ok">${h(ok)}</button></div></div>`;
    document.body.appendChild(ov);
    const okb = ov.querySelector('[data-m="ok"]');
    const upd = () => { if (validate) okb.disabled = !validate(ov); };
    const close = (v) => { document.removeEventListener("keydown", kd); ov.remove(); resolve(v); };
    const kd = (e) => { if (e.key === "Escape") close(null); };
    document.addEventListener("keydown", kd);
    ov.addEventListener("input", upd); ov.addEventListener("change", upd);
    ov.addEventListener("click", (e) => { if (e.target === ov) close(null); const b = e.target.closest("[data-m]"); if (!b) return; if (b.dataset.m === "no") close(null); else if (!b.disabled) close(collect ? collect(ov) : true); });
    upd(); const f = ov.querySelector("input[type=text]") || okb; f.focus();
  });
}

/* ------------------------------------------------------------------ actions */
function closeMenu() { $("#menu").hidden = true; }
function openMenu(el, title, items) {
  const m = $("#menu"), r = el.getBoundingClientRect();
  m.innerHTML = `<div class="h">${h(title)}</div>` + items.map((it, i) => it.sep ? '<div class="sep" style="margin:4px 0"></div>' : `<button data-mi="${i}">${h(it.label)}</button>`).join("");
  m.hidden = false;
  m.style.left = Math.min(r.left, innerWidth - 240) + "px";
  m.style.top = Math.min(r.bottom + 4, innerHeight - 40 - items.length * 32) + "px";
  m.onclick = async (e) => { const b = e.target.closest("[data-mi]"); if (!b) return; closeMenu(); await items[+b.dataset.mi].fn(); };
}
const A = {
  stepGo: (d) => { const i = VIEWS.findIndex((v) => v[0] === S.view), j = i + Number(d.d); if (i >= 0 && VIEWS[j]) A.go({ v: VIEWS[j][0] }); },
  pnav: () => document.body.classList.toggle("navopen"),
  go: async (d) => { document.body.classList.remove("navopen"); if (d.v === "sheets" && S.st) { if (S.view !== "sheets") { try { history.pushState({ v: "sheets" }, ""); } catch (e) { /* ignoré */ } } S.view = "sheets"; await reload(); document.getElementById("main").scrollTop = 0; return; } go(d.v); },
  async addFdc() { const v = $("#newfdc").value; if (await run(() => api("POST", "/api/fdc/add", { name: v }), "Personne ajoutée.")) await reload(); },
  renStart: (d) => { S.editFdc = +d.id; render(); const i = $("#ren"); if (i) { i.focus(); i.select(); } },
  renNo: () => { S.editFdc = null; render(); },
  async renOk(d) { const v = $("#ren").value; if (await run(() => api("POST", "/api/fdc/rename", { id: +d.id, name: v }), "Nom modifié.")) { S.editFdc = null; await reload(); } },
  async actv(d) { await run(() => api("POST", "/api/fdc/active", { id: +d.id, active: d.v === "1" })); await reload(); },
  async pres(d) {
    const id = +d.id, k = d.k, cur = new Set(S.st.day[k === "today" ? "present_today" : "present_tomorrow"]);
    cur.has(id) ? cur.delete(id) : cur.add(id);
    await run(() => api("POST", "/api/day/presence", { date: S.date, [k]: [...cur] })); await reload();
  },
  async ackRoom(d) { await run(() => api("POST", "/api/room/ack", { date: S.date, number: +d.n })); await reload(); },
  async rmRoom(d) { const rm = (S.st.day_rooms || []).find((r) => r.number === +d.n); const cr = rm && (rm.source === "report" || rm.issues.some((i) => i[0] === "report_absent")); if (!confirm(cr ? `La chambre ${d.n} a déjà été faite : la retirer de la liste du jour ?` : `Supprimer la chambre ${d.n} de la liste du jour ?`)) return; await run(() => api("POST", "/api/room/remove", { date: S.date, number: +d.n })); await reload(); },
  async addRoom() { const n = $("#addn").value; if (!n) return toast("Choisissez un numéro de chambre.", true); if (await run(() => api("POST", "/api/room/add", { date: S.date, number: +n, cat: $("#addc").value }), "Chambre ajoutée.")) await reload(); },
  async carryDone() { const r = await run(() => api("POST", "/api/day/carry/done", { date: S.date })); if (r) { toast(r.done.length ? `Chambre(s) ${r.done.join(", ")} : marquée(s) comme déjà faite(s).` : "Rien à retirer."); await reload(); } },
  async applyCarry() { const r = await run(() => api("POST", "/api/day/carry/apply", { date: S.date })); if (r) { toast(r.added.length ? `Ajoutées : ${r.added.join(", ")}` : "Rien à ajouter."); await reload(); } },
  async exAck(d) { await run(() => api("POST", "/api/day/exclude/ack", { date: S.date, number: +d.n })); await reload(); },
  async exOff(d) { await run(() => api("POST", "/api/day/exclude", { date: S.date, number: +d.n, excluded: false })); await reload(); },
  async bed(d) { const r = S.st.rooms.find((x) => x.number === +d.n); const nb = r.bed === "DBL" ? "TWIN" : "DBL"; await run(() => api("POST", "/api/bed", { number: +d.n, bed: nb })); await reload(); },
  async bedsOk() { await run(() => api("POST", "/api/beds/confirm"), "✔ Configuration confirmée et enregistrée."); await reload(); },
  async excl(d) { const n = +d.n, on = S.st.exclusions[n] === undefined; await run(() => api("POST", "/api/day/exclude", { date: S.date, number: n, excluded: on })); await reload(); },
  async pickScen(d) {
    const rooms = (S.reports.suggested_rooms || {})[String(+d.r)] || [];
    const r = await run(() => api("POST", "/api/day/reports", { date: S.date, rooms, done: true }));
    if (r) { S.reportSel = new Set(); S.fresh = true; await reload(); toast(r.report_sel.length ? `✔ Choix pris en compte : ${r.report_sel.length} chambre(s) reportée(s).` : "✔ Choix pris en compte : aucun report."); }
  },
  async repConfirm() {
    const cands = S.reports.candidates, rooms = [...S.reportSel].filter((n) => cands.some((x) => x.number === n));
    const r = await run(() => api("POST", "/api/day/reports", { date: S.date, rooms, done: true }));
    if (r) { S.reportSel = new Set(); S.fresh = true; await reload(); toast(rooms.length ? `✔ Choix pris en compte : ${rooms.length} chambre(s) reportée(s).` : "✔ Choix pris en compte : aucun report."); }
  },
  async repReset() {
    const r = await run(() => api("POST", "/api/day/reports", { date: S.date, rooms: [], done: false }));
    if (r) { S.reportSel = new Set(); await reload(); toast("Choix annulé : la liste est de nouveau affichée."); }
  },
  async generate() {
    const d = S.st.day;
    if (!d.report_done) {
      const draft = [...S.reportSel].length;
      const msg = draft ? `Vous avez coché ${draft} chambre(s) à reporter mais sans cliquer sur « Confirmer ce choix » : elles ne seront PAS reportées.\nGénérer quand même, sans aucun report ?` : "Aucun choix de report n'a été pris en compte : toutes les chambres seront à faire aujourd'hui.\nGénérer quand même ?";
      if (!confirm(msg)) return;
    }
    if (S.st.plan && !confirm("Une proposition est déjà en cours. La remplacer par une nouvelle génération ? (les déplacements manuels seront perdus)")) return;
    const p = await run(async () => { const g = await api("POST", "/api/plan/generate", { date: S.date }); g.auto_reported = await simpleAutoReport(g.id); return g; });
    if (p) { await reload(); go("result"); autoReportToast(p.auto_reported, "Répartition générée : examinez-la avant de valider."); }
  },
  setMode(d) { try { localStorage.setItem("fdc-mode", d.m === "simple" ? "simple" : "adv"); } catch (e) { /* non mémorisé */ } applyMode(); S.helpFrom = null; go(d.m === "simple" ? "simple" : "home"); },
  helpGo(d) { const e = document.getElementById("help" + d.i); if (!e) return; document.querySelectorAll("details.helpd").forEach((x) => (x.open = x === e)); e.scrollIntoView({ behavior: "smooth", block: "start" }); },
  help() { if (S.view !== "help") S.helpFrom = S.view; go("help"); },
  helpBack() { go(S.helpFrom && S.helpFrom !== "help" ? S.helpFrom : getMode() === "simple" ? "simple" : "home"); },
  async fpset(d) { const fp = Object.assign({}, S.st.day.floor_pref || {}); const id = d.id, v = +d.v; if (v) fp[id] = v; else delete fp[id]; await run(() => api("POST", "/api/day/options", { date: S.date, floor_pref: fp })); await reload(); },
  async todoAdd(d) { const ta = document.querySelector(`textarea[data-change=todo][data-f="${d.f}"]`); if (!ta) return; const n = ta.value.split("\n").filter((l) => l.trim()).length; if (n >= 12) { toast("12 lignes au maximum par feuille.", true); return; } ta.value = (ta.value.trim() ? ta.value.replace(/\s+$/, "") + "\n" : "") + d.t; ta.dispatchEvent(new Event("input", { bubbles: true })); ta.dispatchEvent(new Event("change", { bubbles: true })); },
  async todoAll(d) { const src = document.querySelector(`textarea[data-change=todo][data-f="${d.f}"]`); if (!src) return; document.querySelectorAll("textarea[data-change=todo]").forEach((t) => { t.value = src.value; t.dispatchEvent(new Event("input", { bubbles: true })); }); src.dispatchEvent(new Event("change", { bubbles: true })); toast("Tâches copiées sur toutes les feuilles."); },
  async simpleStrict(d) { await run(() => api("POST", "/api/day/options", { date: S.date, strict: d.v === "1" })); await reload(); },
  async simplePc(d) {
    const on = d.v === "1", body = { date: S.date, pc_on: on };
    if (on && !S.st.day.pc_tasks.length) body.pc_tasks = S.st.settings.pc_tasks;
    await run(() => api("POST", "/api/day/options", body)); await reload();
  },
  async simpleGen() {
    if (S.st.plan && !confirm("Une proposition est déjà en cours. La remplacer par une nouvelle ? (les déplacements manuels seront perdus)")) return;
    const p = await run(async () => { await api("POST", "/api/day/options", { date: S.date, bed_checked: true, excl_checked: true }); const g = await api("POST", "/api/plan/generate", { date: S.date }); g.auto_reported = await simpleAutoReport(g.id); return g; });
    if (p) { await reload(); go("result"); autoReportToast(p.auto_reported, "Répartition générée : examinez-la avant de valider."); }
  },
  news() { openNews(); },
  newsClose() { closeNews(); },
  setTheme(d) { setPref("theme", d.v); closeThemeMenu(); if (S.view === "settings") render(); },
  uiLang(d) { FDCI18N.setLang(d.l); render(); },
  setUiLang(d) { FDCI18N.setLang(d.l); closeMenu(); render(); },
  async fdcLang(d) { await run(() => api("POST", "/api/fdc/lang", { id: +d.id, lang: d.l })); await reload(); },
  async mvDo() {
    const m = S.mv, p = S.st.plan, rooms = [...m.sel].filter((n) => (p.assign_by_fdc[m.from] || []).includes(n));
    if (!rooms.length || m.from === m.to) return;
    if (await run(() => api("POST", "/api/plan/move_many", { id: p.id, rooms, to: m.to }))) { m.sel = new Set(); await reload(); toast(`${rooms.length} chambre(s) déplacée(s).`); }
  },
  roomMenu(d, el) {
    const n = +d.n, f = +d.f, p = S.st.plan, items = [];
    p.fdc_ids.filter((x) => x !== f).forEach((x) => items.push({ label: "→ " + p.fdc_names[x], fn: async () => { await run(() => api("POST", "/api/plan/move", { id: p.id, room: n, to: x })); await reload(); } }));
    if (p.cats[n] === "DEP") { items.push({ sep: 1 }); items.push({ label: "⏭ Reporter au lendemain", fn: async () => { await run(() => api("POST", "/api/plan/report", { id: p.id, room: n, reported: true })); await reload(); } }); }
    else { items.push({ sep: 1 }); items.push({ label: "(recouche : non reportable)", fn: () => {} }); }
    openMenu(el, `Chambre ${n} (${p.cats[n]}, ${p.beds[n]})`, items);
  },
  unMenu(d, el) {
    const n = +d.n, p = S.st.plan, items = [];
    if (p.cats[n] === "DEP") items.push({ label: "⏭ Reporter au lendemain", fn: async () => { await run(() => api("POST", "/api/plan/report", { id: p.id, room: n, reported: true })); await reload(); } });
    p.fdc_ids.forEach((x) => items.push({ label: "Attribuer à " + p.fdc_names[x], fn: async () => { await run(() => api("POST", "/api/plan/assign", { id: p.id, room: n, to: x })); await reload(); } }));
    openMenu(el, `Chambre ${n} non attribuée`, items);
  },
  repMenu(d, el) {
    const n = +d.n, p = S.st.plan;
    openMenu(el, `Chambre ${n} reportée`, [{ label: "↩ Rapatrier aujourd'hui (à attribuer)", fn: async () => { await run(() => api("POST", "/api/plan/report", { id: p.id, room: n, reported: false })); await reload(); } }]);
  },
  async rebalance() { const r = await run(async () => { await api("POST", "/api/plan/rebalance", { id: S.st.plan.id, keep_manual: true }); return { m: await simpleAutoReport(S.st.plan.id) }; }); if (r) { await reload(); autoReportToast(r.m, "Répartition rééquilibrée."); } },
  async regen() { if (!confirm("Nouveau tirage : vos déplacements manuels seront perdus. Continuer ?")) return; const r = await run(async () => { await api("POST", "/api/plan/rebalance", { id: S.st.plan.id, keep_manual: false }); return { m: await simpleAutoReport(S.st.plan.id) }; }); if (r) { await reload(); autoReportToast(r.m, "Nouveau tirage effectué."); } },
  async discard() { if (!confirm("Abandonner cette proposition ? (elle reste archivée dans l'historique)")) return; if (await run(() => api("POST", "/api/plan/discard", { id: S.st.plan.id }))) { await reload(); go("prep"); } },
  async validate() { if (!confirm("Valider définitivement cette répartition ? Elle sera figée (vous pourrez toujours créer une nouvelle version).")) return; if (await run(() => api("POST", "/api/plan/validate", { id: S.st.plan.id }), "Répartition validée et sauvegardée.")) await reload(); },
  async newVersion() { if (!confirm("Créer une nouvelle version modifiable ? La version validée actuelle reste conservée tant que la nouvelle n'est pas validée.")) return; if (await run(() => api("POST", "/api/plan/newversion", { date: S.date }))) await reload(); },
  async openDay(d) { S.date = d.d; $("#date").value = S.date; await reload(); go("result"); },
  async saveRules() {
    const body = { cap: +$("#s_cap").value, margin_pct: +$("#s_mp").value, margin_min: +$("#s_mm").value, passe_mode: $("#s_pm").value, default_strict: $("#s_ds").value === "1", hotel: $("#s_h").value, pc_tasks: $("#s_pc").value.split("\n"), todo_sugg: $("#s_ts").value.split("\n"), floors23_edit: $("#s_f23").checked };
    if (S.st.settings.floors23_edit && !body.floors23_edit && !confirm("Désactiver cette option remet TOUTES les chambres des étages 2 et 3 en DBL. Continuer ?")) return;
    if (await run(() => api("POST", "/api/settings", body), "Règles enregistrées.")) await reload();
  },
  toggleScen: () => { S.allScen = !S.allScen; render(); },
  async repLoad(d) {
    const x = S.repHist[+d.i]; if (!x) return;
    const r = await run(() => api("POST", "/api/day/reports", { date: S.date, rooms: x.rooms, done: true }));
    if (r) { await reload(); toast("✔ Choix rechargé : " + (x.rooms.length ? x.rooms.length + " chambre(s) reportée(s)." : "aucun report.")); }
  },
  pref: (d) => { setPref(d.k, d.v); render(); },
  demoPop: (d, el) => { el.classList.remove("popit"); void el.offsetWidth; el.classList.add("popit"); },
  demoToast: () => toast("✔ Voici un message : il glisse depuis le bas."),
  demoDlg: () => modal({ title: "Exemple de fenêtre", html: "<p>Voici l'animation d'ouverture d'une fenêtre.</p>", ok: "Fermer", cancel: null }),
  setTab: (d) => { S.setTab = d.k; render(); },
  async finish() {
    const st = S.st, v = st.validated_plan;
    if (!v) return toast("Validez d'abord la répartition.", true);
    const opened = !!st.day.sheets_at;
    const r = await modal({ title: "✔ Terminer la journée du " + h(frDate(S.date)), ok: "Terminer et archiver", okCls: "g",
      html: `<ul class="chk"><li>Répartition validée (version ${v.version})</li><li class="${opened ? "" : "warn"}">${opened ? "Feuilles PDF ouvertes / téléchargées" : "<b>Vous n'avez pas encore ouvert les feuilles PDF.</b> Vous pourrez toujours les retrouver dans les archives."}</li></ul>
      <p class="small muted">Tout sera sauvegardé (répartition, équipe, exclusions, reports) et rangé dans « Journées terminées ». Puis la journée suivante s'ouvre, vide.</p>
      <label><input type="checkbox" id="m_team" checked> Garder la liste des personnes présentes (prévues demain)</label>
      <label><input type="checkbox" id="m_excl" checked> Garder les chambres exclues (à revérifier demain)</label>`,
      collect: (ov) => ({ keep_team: ov.querySelector("#m_team").checked, keep_excl: ov.querySelector("#m_excl").checked }) });
    if (!r) return;
    const res = await run(() => api("POST", "/api/day/finish", Object.assign({ date: S.date }, r)));
    if (!res) return;
    S.date = res.next_date; $("#date").value = S.date; S.reportSel = new Set(); S.importInfo = null; S.arch = null;
    await reload(); go("home");
    toast(`✔ Journée terminée et archivée. Nouvelle journée : ${frDate(S.date)}.${res.carried_rooms && res.carried_rooms.length ? " " + res.carried_rooms.length + " chambre(s) reportée(s) à retrouver." : ""}`);
  },
  async reopen() {
    if (!confirm("Rouvrir cette journée ? Elle redevient consultable (la répartition validée reste figée ; « Modifier » crée une nouvelle version).")) return;
    if (await run(() => api("POST", "/api/day/reopen", { date: S.date }), "Journée rouverte.")) await reload();
  },
  async viewArch(d) { const a = await run(() => api("GET", "/api/archive?id=" + d.id)); if (a) { S.arch = a; go("archive"); } },
  async resetAsk() {
    const scope = (document.querySelector("input[name=rscope]:checked") || {}).value || "days", delBk = $("#r_bk").checked;
    const what = scope === "all" ? "<b>TOUTES les données</b> (journées, archives, équipe, configuration Twin/DBL, paramètres, journal)" : "<b>toutes les journées</b> (imports, répartitions, archives, reports)";
    const r = await modal({ title: "⚠ Supprimer la base de données ?", ok: "Supprimer définitivement", okCls: "d solid", validate: (ov) => ov.querySelector("#m_conf").value.trim().toUpperCase() === "SUPPRIMER",
      html: `<p>Vous allez effacer ${what}.</p><p class="small">${delBk ? "<b>Les sauvegardes seront aussi supprimées : aucun retour possible.</b>" : "Une sauvegarde de sécurité est créée juste avant ; vous pourrez la restaurer dans Paramètres › Sauvegardes."}</p>
      <p>Pour confirmer, tapez <b>SUPPRIMER</b> :</p><input type="text" id="m_conf" autocomplete="off" placeholder="SUPPRIMER">`,
      collect: (ov) => ov.querySelector("#m_conf").value });
    if (!r) return;
    if (!(await run(() => api("POST", "/api/reset", { scope, confirm: r, delete_backups: delBk })))) return;
    S.bk = null; S.audit = null; S.arch = null; S.reportSel = new Set(); S.importInfo = null;
    await reload(); toast("Base de données vidée : l'application est propre.");
  },
  async backup() { const r = await run(() => api("POST", "/api/backup"), "Sauvegarde créée."); if (r) { S.bk = (await api("GET", "/api/backups")).backups; render(); } },
  async exportAll() {
    const r = await run(() => api("GET", "/api/export"));
    if (!r) return;
    const d = new Date(), p = (n) => String(n).padStart(2, "0");
    FDCViewer.download(new Blob([r.text], { type: "application/json" }), `GestionFDC_sauvegarde_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`);
    toast("Fichier exporté : gardez-le en lieu sûr (Drive, e-mail…).");
  },
  async installApp() { const e = window.__installEvt; if (!e) return; e.prompt(); try { await e.userChoice; } catch (x) { /* ignoré */ } window.__installEvt = null; render(); },
  async loadBk() { S.bk = (await api("GET", "/api/backups")).backups; render(); },
  async loadAudit() { S.audit = (await api("GET", "/api/audit")).log; render(); },
  async restore(d) {
    if (!confirm(`Restaurer la sauvegarde « ${d.n} » ?\nL'état actuel sera d'abord sauvegardé automatiquement.`)) return;
    const r = await run(() => api("POST", "/api/restore", { name: d.n }), "Sauvegarde restaurée.");
    if (r) { S.bk = null; S.audit = null; await reload(); }
  },
};
const CH = {
  async cat(el) { if (!el.value) return; await run(() => api("POST", "/api/room/cat", { date: S.date, number: +el.dataset.n, cat: el.value })); await reload(); },
  async strict(el) { await run(() => api("POST", "/api/day/options", { date: S.date, strict: el.value === "1" })); await reload(); },
  async pcon(el) { await run(() => api("POST", "/api/day/options", { date: S.date, pc_on: el.checked })); await reload(); },
  async pcfdc(el) { await run(() => api("POST", "/api/day/options", { date: S.date, pc_fdc: el.value ? +el.value : null })); await reload(); },
  async pctask(el) { const set = new Set(S.st.day.pc_tasks); el.checked ? set.add(el.dataset.t) : set.delete(el.dataset.t); await run(() => api("POST", "/api/day/options", { date: S.date, pc_tasks: [...set] })); await reload(); },
  async forecast(el) { const r = await run(() => api("POST", "/api/day/forecast", { date: S.date, rooms: el.value })); if (r) { toast(r.note); await reload(); } },
  repsel(el) { const n = +el.dataset.n; el.checked ? S.reportSel.add(n) : S.reportSel.delete(n); S.pop = String(n); render(); },
  repNone() { S.reportSel = new Set(); render(); },
  async bkopt() { const body = { backup_on_start: $("#s_bs").checked, keep_backups: +$("#s_kb").value }; if (await run(() => api("POST", "/api/settings", body), "Réglage enregistré.")) await reload(); },
  async bedchk(el) { await run(() => api("POST", "/api/day/options", { date: S.date, bed_checked: el.checked })); await reload(); },
  async exchk(el) { await run(() => api("POST", "/api/day/options", { date: S.date, excl_checked: el.checked })); await reload(); },
  async passe(el) { const passe = {}; document.querySelectorAll("[data-change=passe]").forEach((i) => (passe[i.dataset.f] = i.value)); await run(() => api("POST", "/api/plan/passe", { id: S.st.plan.id, passe })); },
  mvfrom(el) { S.mv.from = +el.value; S.mv.sel = new Set(); render(); },
  mvto(el) { S.mv.to = +el.value; render(); },
  mvsel(el) { const n = +el.dataset.n; el.checked ? S.mv.sel.add(n) : S.mv.sel.delete(n); render(); },
  async todo(el) { const pl = S.st.plan || S.st.validated_plan; if (!pl) return; const todo = {}; document.querySelectorAll("[data-change=todo]").forEach((i) => (todo[i.dataset.f] = i.value)); const r = await run(() => api("POST", "/api/plan/todo", { id: pl.id, todo })); if (r) pl.todo = r.todo; },
  async fdclang(el) { await run(() => api("POST", "/api/fdc/lang", { id: +el.dataset.id, lang: el.value })); await reload(); },
  async fpref(el) { const fp = {}; document.querySelectorAll("select[data-change=fpref]").forEach((x) => { if (x.value) fp[x.dataset.id] = +x.value; }); await run(() => api("POST", "/api/day/options", { date: S.date, floor_pref: fp })); await reload(); },
  async planpc(el) { await run(() => api("POST", "/api/plan/pc", { id: S.st.plan.id, fdc: +el.value })); await reload(); },
};
document.addEventListener("click", (e) => {
  if (!e.target.closest("#menu")) closeMenu();
  if (document.body.classList.contains("navopen") && !e.target.closest("#nav,#pbar,#menubtn")) document.body.classList.remove("navopen");
  const pa = e.target.closest("a[href^='/api/pdf']"); if (pa) { e.preventDefault(); openPdf(pa.getAttribute("href")); return; }
  const el = e.target.closest("[data-act]"); if (!el) return;
  if (el.tagName === "A" && el.getAttribute("href") === "#") e.preventDefault();
  if (el.dataset.n && el.closest(".room,.chip")) S.pop = el.dataset.n;
  const fn = A[el.dataset.act]; if (fn) fn(el.dataset, el);
});
document.addEventListener("change", (e) => {
  const el = e.target.closest("[data-change]");
  if (el && CH[el.dataset.change]) return CH[el.dataset.change](el);
  if (e.target.id === "file") doImport(e.target.files[0]);
  if (e.target.id === "bkfile") doImportBackup(e.target.files[0]);
});
async function doImportBackup(file) {
  if (!file) return;
  if (!confirm("Remplacer TOUTES les données de l'application par celles de ce fichier ?\nL'état actuel est d'abord sauvegardé automatiquement.")) return;
  const buf = await file.arrayBuffer();
  const r = await run(() => api("POST", "/api/import-backup", null, buf), "Données importées.");
  if (r) { S.bk = null; S.audit = null; S.arch = null; S.reportSel = new Set(); S.importInfo = null; await reload(); }
}
document.addEventListener("toggle", (e) => { if (e.target.dataset && e.target.dataset.tg === "man") S.manOpen = e.target.open; }, true);
document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches && e.target.matches("tr[data-act]")) e.target.click(); });
document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.id === "newfdc") A.addFdc(); if (e.key === "Enter" && e.target.id === "ren") A.renOk(e.target.dataset); });

/* ------------------------------------------------------------------ thème / préférences d'affichage */
$("#theme").addEventListener("click", (e) => { e.stopPropagation(); toggleThemeMenu(); });
$("#menubtn").addEventListener("click", () => document.body.classList.toggle("navopen"));
try { const old = localStorage.getItem("fdc-theme"); if (old && !localStorage.getItem("fdc-prefs")) { localStorage.setItem("fdc-prefs", JSON.stringify(Object.assign({}, PREF_DEF, { theme: old }))); } } catch (e) { /* ignoré */ }
applyPrefs();
window.addEventListener("resize", applyPrefs);


/* ------------------------------------------------------------------ thèmes (mini liste) */

function themeItems(cur) {
  return THEMES.map(([id, em, name, sw]) => `<button class="thitem ${cur === id ? "on" : ""}" role="menuitemradio" aria-checked="${cur === id}" data-act="setTheme" data-v="${id}"><span class="sw">${sw.map((c) => `<i style="background:${c}"></i>`).join("")}</span><span class="em">${em}</span><span class="nm">${h(name)}</span><span class="ck">${cur === id ? "✓" : ""}</span></button>`).join("");
}
function closeThemeMenu() { const m = document.getElementById("thememenu"); if (m) m.remove(); const b = document.getElementById("theme"); if (b) b.setAttribute("aria-expanded", "false"); }
function toggleThemeMenu() {
  if (document.getElementById("thememenu")) { closeThemeMenu(); return; }
  closeMenu();
  const m = document.createElement("div"); m.id = "thememenu"; m.className = "pop"; m.setAttribute("role", "menu");
  m.innerHTML = `<div class="pop-t">Choisir un thème</div><div class="thlist">${themeItems(prefs().theme)}</div>`;
  document.body.appendChild(m);
  const b = document.getElementById("theme"), r = b.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight, mw = m.offsetWidth;
  const below = r.top < vh / 2; m.style.maxHeight = (below ? vh - r.bottom - 14 : r.top - 14) + "px";
  const mh = m.offsetHeight;
  m.style.top = Math.max(8, below ? r.bottom + 8 : r.top - mh - 8) + "px";
  const left = r.left > vw / 2 ? r.right - mw : r.left; m.style.left = Math.max(8, Math.min(left, vw - mw - 8)) + "px";
  b.setAttribute("aria-expanded", "true");
  const on = m.querySelector(".thitem.on") || m.querySelector(".thitem"); if (on) on.focus();
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeThemeMenu(); closeNews(); } });
window.addEventListener("resize", closeThemeMenu);

/* ------------------------------------------------------------------ nouveautés (fenêtre flottante) */
function newsSeen() { try { return parseInt(localStorage.getItem("fdc-seen-news") || "0", 10) || 0; } catch (e) { return 0; } }
function newsUnseen() { return newsSeen() < FDC_NEWS[0].n; }
function newsDot() { const d = document.querySelector("#newsbtn .ndot"); if (d) d.hidden = !newsUnseen(); document.querySelectorAll(".navnews .ndot").forEach((x) => { x.hidden = !newsUnseen(); }); }
function closeNews() { const o = document.getElementById("newsov"); if (!o) return; o.classList.add("out"); setTimeout(() => o.remove(), 160); }
function openNews() {
  if (document.getElementById("newsov")) return;
  closeThemeMenu(); document.body.classList.remove("navopen");
  const L = (window.FDCI18N && FDCI18N.lang) || "fr", k = L === "en" ? 1 : L === "pl" ? 2 : L === "it" ? 3 : 0;
  const loc = (window.FDCI18N && FDCI18N.locale()) || "fr-FR";
  const dt = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(loc, { day: "numeric", month: "long", year: "numeric" }); };
  const entry = (e, first) => `<section class="nw ${first ? "first" : ""}"><div class="nw-h"><span class="nw-n">${e.n}</span><div><b>${h(e.t[k])}</b><small>${h(dt(e.d))}</small></div>${first ? `<span class="nw-new">Nouveau</span>` : ""}</div><ul>${e.i.map((x) => `<li><span class="nw-e" aria-hidden="true">${x[0]}</span><span>${h(x[k + 1])}</span></li>`).join("")}</ul></section>`;
  const [first, ...older] = FDC_NEWS;
  const o = document.createElement("div"); o.id = "newsov"; o.className = "newsov"; o.setAttribute("role", "dialog"); o.setAttribute("aria-modal", "true"); o.setAttribute("aria-label", "Nouveautés");
  o.innerHTML = `<div class="news"><div class="news-top"><div class="news-spark" aria-hidden="true">✨</div><div><h2>Nouveautés</h2><p>Ce qui change à chaque mise à jour</p></div><button class="news-x" data-act="newsClose" aria-label="Fermer">✕</button></div>
   <div class="news-body"><div data-notr>${entry(first, true)}</div>
   ${older.length ? `<details class="news-old"><summary>Mises à jour précédentes</summary><div data-notr>${older.map((e) => entry(e, false)).join("")}</div></details>` : ""}</div>
   <div class="news-foot"><button class="btn p big" data-act="newsClose">Compris !</button></div></div>`;
  o.addEventListener("click", (e) => { if (e.target === o) closeNews(); });
  document.body.appendChild(o);
  try { localStorage.setItem("fdc-seen-news", String(FDC_NEWS[0].n)); } catch (e) { /* non mémorisé */ }
  newsDot();
  const b = o.querySelector(".news-foot .btn"); if (b) b.focus();
}

/* ------------------------------------------------------------------ démarrage */
async function init() {
  applyMode();
  if (window.FDCI18N) FDCI18N.start();
  const di = $("#date");
  di.value = S.date;
  di.addEventListener("change", async () => { if (!di.value) return; S.date = di.value; S.reportSel = new Set(); S.importInfo = null; await reload(); });
  await window.FDC.ready;
  await reload();
  history.replaceState({ v: S.view }, "");
  // après une mise à jour : la fenêtre « Nouveautés » s'ouvre une seule fois (pas pendant les tests automatiques)
  if (!navigator.webdriver && newsUnseen()) setTimeout(() => { if (!document.querySelector(".ov")) openNews(); }, 900);
}
window.addEventListener("error", (e) => toast("Erreur d'affichage : " + e.message, true));
window.addEventListener("unhandledrejection", (e) => { const m = e.reason && e.reason.message ? e.reason.message : String(e.reason || "erreur"); toast("Erreur : " + m, true); });

/* Mise à jour installée en arrière-plan : une barre propose de recharger (les données sont déjà enregistrées, rien n'est perdu) */
function showUpdateBar() {
  if (document.getElementById("updbar")) return;
  const b = document.createElement("div"); b.id = "updbar"; b.setAttribute("role", "status");
  b.innerHTML = `<span>✨</span><span>Une mise à jour est prête.</span><button class="btn" type="button">Recharger</button>`;
  b.querySelector("button").addEventListener("click", () => location.reload());
  document.body.appendChild(b);
}
window.addEventListener("fdc-update", showUpdateBar);
if (window.__updateReady) showUpdateBar();

/* Appli laissée ouverte d'un jour à l'autre : on passe à la date du jour (sauf si une autre date a été choisie à la main) */
let lastToday = localToday();
async function checkNewDay() {
  const t = localToday();
  if (t === lastToday) return;
  const wasToday = S.date === lastToday; lastToday = t;
  if (!wasToday || document.querySelector(".ov")) return;
  S.date = t; $("#date").value = t; S.reportSel = new Set(); S.importInfo = null;
  try { await reload(); toast("Nouvelle journée : la date a été mise à jour."); } catch (e) { /* non bloquant */ }
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkNewDay(); });
window.addEventListener("focus", checkNewDay);
init().catch((e) => { document.getElementById("main").innerHTML = `<div class="msg bad"><b>Impossible de démarrer.</b> ${h(e.message)}${/déjà ouverte/.test(e.message) ? "" : "<br><br>Vérifiez que le stockage du navigateur n'est pas bloqué (navigation privée, stockage désactivé), puis rouvrez l'application."}</div>`; });

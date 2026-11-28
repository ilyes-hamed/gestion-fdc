/* Démarrage : base locale (IndexedDB), pdf.js, service worker (mode hors connexion), installation. */
(function () {
  "use strict";
  const store = new FDCStore.IdbStore();
  const app = new FDCApi.App(store);
  FDCPdfText.setLoader(async () => {
    const m = await import("./vendor/pdf.min.mjs");
    m.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", document.baseURI).href;
    return m;
  });
  FDCPdfText.docOptions = { standardFontDataUrl: new URL("./vendor/standard_fonts/", document.baseURI).href };

  // Une seule fenêtre à la fois : deux fenêtres ouvertes pourraient s'écraser mutuellement les données.
  const gotLock = new Promise((resolve) => {
    if (!navigator.locks) return resolve(true);
    navigator.locks.request("gestion-fdc-ouverte", { ifAvailable: true }, (lock) => {
      if (!lock) { resolve(false); return; }
      resolve(true);
      return new Promise(() => {});          // on garde le verrou tant que la page est ouverte
    }).catch(() => resolve(true));
  });
  const ready = gotLock.then(async (ok) => {
    if (!ok) throw new Error("L'application est déjà ouverte dans une autre fenêtre ou un autre onglet. Fermez l'autre fenêtre, puis rouvrez celle-ci (cela évite de mélanger ou d'écraser vos données).");
    await app.init();
  });
  const clone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
  window.FDC = {
    app, ready,
    call: (m, p, q, b, raw) => app.call(m, p, q, clone(b), raw).then((r) => ({ status: r.status, body: clone(r.body) })),
    pdf: (q) => app.pdf(q),
  };

  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); window.__installEvt = e; if (window.render && window.S && S.st && S.view === "settings") render(); });
  window.addEventListener("appinstalled", () => { window.__installEvt = null; });
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    const hadController = !!navigator.serviceWorker.controller;      // faux à la toute première installation : rien à proposer
    let first = !hadController;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (first) { first = false; return; }
      window.__updateReady = true; window.dispatchEvent(new Event("fdc-update"));
    });
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").then((reg) => {
        // appli laissée ouverte (PC du travail) : on cherche une nouvelle version quand la fenêtre redevient visible
        document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
      }).catch(() => { /* hors connexion impossible mais l'appli marche en ligne */ });
    });
  }
})();

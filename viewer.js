/* Aperçu / impression / enregistrement des feuilles PDF, entièrement sur le téléphone. */
(function (root) {
  "use strict";
  let ov = null, state = null;

  function download(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; a.rel = "noopener";
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
  }
  async function share(blob, name) {
    const f = new File([blob], name, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: name }); return true; }
    return false;
  }
  const isOpen = () => !!ov;
  function close(fromPop) {
    if (!ov) return;
    ov.remove(); ov = null; state = null; document.body.classList.remove("pdfopen", "printing");
    if (!fromPop && history.state && history.state.viewer) { try { history.back(); } catch (e) { /* ignoré */ } }
  }
  async function show(blob, fname, bytes) {
    close(true);
    ov = document.createElement("div");
    ov.id = "pdfview";
    const canShare = !!(navigator.canShare && navigator.canShare({ files: [new File([blob], fname, { type: blob.type })] }));
    ov.innerHTML = `<div class="pvbar"><b class="pvt">${String(fname).replace(/[<&>]/g, "")}</b>
      <button class="btn p" data-pv="print">🖨 Imprimer</button>
      <button class="btn" data-pv="save">⬇ Enregistrer</button>${canShare ? '<button class="btn" data-pv="share">↗ Partager</button>' : ""}
      <button class="btn" data-pv="close">✕ Fermer</button></div>
      <div class="pvpages"><p class="pvload">Préparation de l'aperçu…</p></div>`;
    document.body.appendChild(ov);
    document.body.classList.add("pdfopen");
    try { history.pushState({ viewer: true, v: root.S && root.S.view }, ""); } catch (e) { /* ignoré */ }
    state = { blob, fname };
    ov.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-pv]"); if (!b) return;
      const k = b.dataset.pv;
      if (k === "close") close();
      else if (k === "save") { download(blob, fname); root.toast("PDF enregistré dans vos téléchargements."); }
      else if (k === "share") { try { await share(blob, fname); } catch (x) { if (x && x.name !== "AbortError") root.toast("Partage impossible : " + x.message, true); } }
      else if (k === "print") {
        document.body.classList.add("printing");
        const done = () => { document.body.classList.remove("printing"); window.removeEventListener("afterprint", done); };
        window.addEventListener("afterprint", done);
        setTimeout(() => window.print(), 50);
      }
    });
    try {
      const pdfjs = await root.FDCPdfText.getPdfjs();
      const doc = await pdfjs.getDocument(Object.assign({ data: new Uint8Array(bytes).slice() }, root.FDCPdfText.docOptions || {})).promise;
      const box = ov.querySelector(".pvpages"); box.innerHTML = "";
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      for (let p = 1; p <= doc.numPages; p++) {
        if (!ov) return;
        const page = await doc.getPage(p);
        const v0 = page.getViewport({ scale: 1 });
        const cssW = Math.max(280, Math.min(box.clientWidth - 16, 860));
        const scale = Math.max(cssW * dpr, 1400) / v0.width;
        const vp = page.getViewport({ scale });
        const cv = document.createElement("canvas");
        cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
        cv.style.width = cssW + "px"; cv.style.height = Math.round(cssW * vp.height / vp.width) + "px";
        const wrap = document.createElement("div"); wrap.className = "pvpage"; wrap.appendChild(cv); box.appendChild(wrap);
        await page.render({ canvasContext: cv.getContext("2d"), viewport: vp }).promise;
      }
    } catch (e) {
      if (ov) ov.querySelector(".pvpages").innerHTML = `<p class="pvload">Aperçu indisponible (${String(e && e.message || e)}). Utilisez « Enregistrer » pour ouvrir le PDF avec une autre application.</p>`;
    }
  }
  async function openPdf(href) {
    const u = new URL(href, location.href);
    const q = Object.fromEntries(u.searchParams);
    root.toast("Préparation du PDF…");
    const r = await root.FDC.pdf(q);
    if (r.status !== 200) { root.toast((r.body && r.body.error) || "PDF impossible.", true); return; }
    const blob = new Blob([r.data], { type: "application/pdf" });
    if (q.dl === "1") { download(blob, r.fname); root.toast("PDF enregistré dans vos téléchargements."); }
    else await show(blob, r.fname, r.data);
    try { await root.reload(); } catch (e) { /* ignoré */ }
  }
  root.FDCViewer = { show, close, isOpen, download, share };
  root.openPdf = openPdf;
})(window);

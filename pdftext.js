/* Lecture du texte d'un PDF avec pdf.js (sur le téléphone) : reconstruit les lignes comme pdfplumber (tolérance verticale 3, horizontale 3). */
(function (root) {
  "use strict";
  let loader = null;
  function setLoader(fn) { loader = fn; }
  async function getPdfjs() {
    if (!loader) throw new Error("pdf.js non disponible");
    return await loader();
  }
  function linesFromItems(items) {
    const its = items.filter((it) => typeof it.str === "string" && it.transform && it.str.length)
      .map((it) => ({ s: it.str, x: it.transform[4], y: it.transform[5], w: it.width || 0 }));
    its.sort((a, b) => b.y - a.y || a.x - b.x);
    const groups = [];
    let cur = [], last = null;
    for (const it of its) {
      if (last !== null && last - it.y > 3) { groups.push(cur); cur = []; }
      cur.push(it); last = it.y;
    }
    if (cur.length) groups.push(cur);
    const lines = [];
    for (const g of groups) {
      g.sort((a, b) => a.x - b.x);
      let text = "", prevEnd = null;
      for (const it of g) {
        if (text && prevEnd !== null && !/\s$/.test(text) && !/^\s/.test(it.s) && it.x - prevEnd > 3) text += " ";
        text += it.s;
        prevEnd = it.x + it.w;
      }
      const t = text.replace(/\s+/g, " ").trim();
      if (t) lines.push(t);
    }
    return lines;
  }
  async function extractLines(bytes) {
    const pdfjs = await getPdfjs();
    const task = pdfjs.getDocument(Object.assign({ data: new Uint8Array(bytes).slice(), isEvalSupported: false, useSystemFonts: false, disableFontFace: true }, api.docOptions || {}));
    const doc = await task.promise;
    const lines = [];
    try {
      for (let p = 1; p <= doc.numPages; p++) {
        const page = await doc.getPage(p);
        const tc = await page.getTextContent();
        lines.push(...linesFromItems(tc.items));
        page.cleanup();
      }
    } finally { try { await task.destroy(); } catch (e) { /* ignoré */ } }
    return lines;
  }
  const api = { extractLines, linesFromItems, setLoader, getPdfjs, docOptions: null };
  root.FDCPdfText = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof self !== "undefined" ? self : globalThis);

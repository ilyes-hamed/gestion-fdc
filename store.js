/* Stockage durable sur le téléphone (IndexedDB). MemStore = même interface en mémoire, pour les tests. */
(function (root) {
  "use strict";
  const DB_NAME = "gestion-fdc", DB_VER = 1;

  async function gzip(text) {
    if (typeof CompressionStream === "undefined") return { z: false, d: text };
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
    return { z: true, d: await new Response(stream).arrayBuffer() };
  }
  async function gunzip(rec) {
    if (!rec.z) return rec.d;
    const stream = new Blob([rec.d]).stream().pipeThrough(new DecompressionStream("gzip"));
    return await new Response(stream).text();
  }

  class IdbStore {
    async open() {
      this.db = await new Promise((res, rej) => {
        const rq = indexedDB.open(DB_NAME, DB_VER);
        rq.onupgradeneeded = () => {
          const db = rq.result;
          for (const s of ["main", "backups", "files"]) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
        };
        rq.onsuccess = () => res(rq.result);
        rq.onerror = () => rej(rq.error);
        rq.onblocked = () => rej(new Error("Base verrouillée par un autre onglet."));
      });
      this.db.onversionchange = () => this.db.close();
    }
    _tx(store, mode, fn) {
      return new Promise((res, rej) => {
        let tx;
        try { tx = this.db.transaction(store, mode, { durability: "strict" }); } catch (e) { tx = this.db.transaction(store, mode); }
        let out;
        tx.oncomplete = () => res(out);
        tx.onerror = () => rej(tx.error || new Error("Erreur d'enregistrement"));
        tx.onabort = () => rej(tx.error || new Error("Enregistrement annulé (espace insuffisant ?)"));
        out = fn(tx.objectStore(store));
      });
    }
    _get(store, key) {
      return new Promise((res, rej) => {
        const rq = this.db.transaction(store, "readonly").objectStore(store).get(key);
        rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error);
      });
    }
    async loadMain() { const r = await this._get("main", "db"); return r === undefined ? null : r; }
    async saveMain(text) { await this._tx("main", "readwrite", (s) => { s.put(text, "db"); }); }
    async listBackups() {
      return await new Promise((res, rej) => {
        const out = [];
        const rq = this.db.transaction("backups", "readonly").objectStore("backups").openCursor();
        rq.onsuccess = () => { const c = rq.result; if (c) { out.push({ name: c.key, size: c.value.size, mtime: c.value.mtime }); c.continue(); } else res(out); };
        rq.onerror = () => rej(rq.error);
      });
    }
    async putBackup(name, size, mtime, text) { const z = await gzip(text); await this._tx("backups", "readwrite", (s) => { s.put({ size, mtime, z: z.z, d: z.d }, name); }); }
    async getBackup(name) { const r = await this._get("backups", name); return r ? await gunzip(r) : null; }
    async deleteBackup(name) { await this._tx("backups", "readwrite", (s) => { s.delete(name); }); }
    async putFile(id, bytes) { await this._tx("files", "readwrite", (s) => { s.put(bytes, id); }); }
    async getFile(id) { return await this._get("files", id); }
    async clearFiles() { await this._tx("files", "readwrite", (s) => { s.clear(); }); }
    async persistent() { try { return navigator.storage && navigator.storage.persist ? await navigator.storage.persist() : false; } catch (e) { return false; } }
  }

  class MemStore {
    constructor() { this.main = null; this.bk = new Map(); this.files = new Map(); this.failNext = false; this.saves = 0; }
    async open() {}
    async loadMain() { return this.main; }
    async saveMain(t) { if (this.failNext) { this.failNext = false; throw new Error("quota"); } this.main = t; this.saves++; }
    async listBackups() { return [...this.bk].map(([name, v]) => ({ name, size: v.size, mtime: v.mtime })); }
    async putBackup(name, size, mtime, text) { this.bk.set(name, { size, mtime, text }); }
    async getBackup(name) { const v = this.bk.get(name); return v ? v.text : null; }
    async deleteBackup(name) { this.bk.delete(name); }
    async putFile(id, b) { this.files.set(id, b); }
    async getFile(id) { return this.files.get(id); }
    async clearFiles() { this.files.clear(); }
    async persistent() { return true; }
  }
  const api = { IdbStore, MemStore };
  root.FDCStore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof self !== "undefined" ? self : globalThis);

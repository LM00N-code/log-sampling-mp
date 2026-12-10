/* Penyimpanan lokal: state di IndexedDB, foto (Blob) di IndexedDB terpisah.
   Migrasi otomatis dari localStorage v0.1 tanpa menghapus data lama sebelum terverifikasi. */
"use strict";
const Store = (() => {
  const OLD_KEY = "sampling-mp-v1";
  let stateDb = null, fotoDb = null, timer = null, pending = null;
  const status = { ok: true, lastError: "", migrated: false, persisted: null };

  function open(name, store) {
    return new Promise((res, rej) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(store);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function sdb() { return stateDb || (stateDb = await open("sampling-mp-state", "kv")); }
  async function fdb() { return fotoDb || (fotoDb = await open("sampling-mp-foto", "foto")); }
  function tx(db, store, mode, fn) {
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode), out = fn(t.objectStore(store));
      t.oncomplete = () => res(out && out.result);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error("Transaksi dibatalkan"));
    });
  }
  async function getKV(key) { const db = await sdb(); return tx(db, "kv", "readonly", (s) => s.get(key)); }
  async function putKV(key, val) { const db = await sdb(); return tx(db, "kv", "readwrite", (s) => s.put(val, key)); }

  async function load() {
    let st = null;
    try { st = await getKV("state"); } catch (e) { status.ok = false; status.lastError = "IndexedDB tidak bisa dibuka: " + e.message; }
    if (!st) {
      const raw = localStorage.getItem(OLD_KEY);
      if (raw) {
        const old = JSON.parse(raw);
        await putKV("state", old);
        const back = await getKV("state");
        if (JSON.stringify(back) === JSON.stringify(old)) {
          localStorage.setItem(OLD_KEY + "-cadangan-v01", raw);
          localStorage.removeItem(OLD_KEY);
          status.migrated = true;
          st = back;
        } else {
          status.lastError = "Migrasi v0.1 belum terverifikasi; data lama tetap di localStorage.";
          st = old;
        }
      }
    }
    try { if (navigator.storage && navigator.storage.persist) status.persisted = await navigator.storage.persist(); } catch (e) {}
    return st;
  }

  function save(state) {
    pending = state;
    clearTimeout(timer);
    timer = setTimeout(flush, 250);
  }
  async function flush() {
    if (!pending) return;
    const s = pending; pending = null;
    try { await putKV("state", s); status.ok = true; status.lastError = ""; }
    catch (e) { status.ok = false; status.lastError = e.name === "QuotaExceededError" ? "Penyimpanan HP penuh" : e.message; }
    if (Store.onSaved) Store.onSaved(status);
  }

  async function fotoPut(id, blob) { const db = await fdb(); return tx(db, "foto", "readwrite", (s) => s.put(blob, id)); }
  async function fotoGet(id) { try { const db = await fdb(); return await tx(db, "foto", "readonly", (s) => s.get(id)); } catch (e) { return null; } }
  async function fotoDel(id) { const db = await fdb(); return tx(db, "foto", "readwrite", (s) => s.delete(id)); }
  async function fotoClear() { const db = await fdb(); return tx(db, "foto", "readwrite", (s) => s.clear()); }
  async function estimate() { try { const e = await navigator.storage.estimate(); return e; } catch (x) { return null; } }

  window.addEventListener("pagehide", () => { if (pending) flush(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && pending) flush(); });

  return { load, save, flush, status, fotoPut, fotoGet, fotoDel, fotoClear, estimate, onSaved: null };
})();

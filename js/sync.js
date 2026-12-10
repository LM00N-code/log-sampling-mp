/* Sinkronisasi ke Google Apps Script.
   - Data: dibandingkan dengan versi terakhir yang diterima server; yang berubah dikirim (upsert per kunci).
   - Foto: antrean sendiri dengan percobaan ulang bertahap.
   Status data dan foto terpisah: data terkirim tidak berarti foto terkirim. */
"use strict";
const Sync = (() => {
  const BATCH = 40, DELETABLE = ["insiden", "kecepatan"];
  const st = { running: false, lastOk: null, lastError: "", pendingData: 0, pendingFoto: 0, failedFoto: 0 };
  let timer = null, S = null, getRecords = null, onChange = null;

  function init(state, recordsFn, changeFn) {
    S = state; getRecords = recordsFn; onChange = changeFn;
    if (!S.sync) S.sync = { sent: {} };
    window.addEventListener("online", () => schedule(500));
    setInterval(() => schedule(0), 30000);
    count();
  }
  function setState(state) { S = state; if (!S.sync) S.sync = { sent: {} }; count(); }
  function enabled() { return !!(S && S.settings.endpoint && S.settings.pin); }

  function diff() {
    const recs = getRecords(), now = {}, out = [];
    recs.forEach((r) => {
      const k = r.table + "|" + r.key, j = JSON.stringify(r.row);
      now[k] = 1;
      if (S.sync.sent[k] !== j) out.push(Object.assign({ _json: j, _k: k }, r));
    });
    Object.keys(S.sync.sent).forEach((k) => {
      if (now[k]) return;
      const [table, ...rest] = k.split("|");
      if (DELETABLE.includes(table) && S.sync.sent[k] !== "__deleted__") out.push({ table, key: rest.join("|"), deleted: true, row: {}, updated: new Date().toISOString(), _json: "__deleted__", _k: k });
    });
    return out;
  }
  function count() {
    if (!S) return;
    try { st.pendingData = diff().length; } catch (e) { st.pendingData = 0; }
    const f = (S.foto || []).filter((x) => !x.remote);
    st.pendingFoto = f.filter((x) => x.status !== "COMPLETE").length;
    st.failedFoto = f.filter((x) => x.status === "NEEDS_ATTENTION").length;
  }
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(run, ms == null ? 3000 : ms); }

  async function call(body) {
    const res = await fetch(S.settings.endpoint, {
      method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, redirect: "follow",
      body: JSON.stringify(Object.assign({ pin: S.settings.pin, deviceId: S.settings.device, appVersion: APP_VERSION }, body)),
    });
    const text = await res.text();
    let j; try { j = JSON.parse(text); } catch (e) { throw new Error("Respons server bukan JSON (HTTP " + res.status + ")"); }
    if (!j.ok && j.error) {
      const msg = { BAD_PIN: "PIN salah", PIN_LOCKED: "PIN terkunci 15 menit karena terlalu sering salah", SERVER_ERROR: "Error server: " + (j.message || "") }[j.error] || j.error;
      const err = new Error(msg); err.code = j.error; throw err;
    }
    return j;
  }

  async function run() {
    count();
    if (st.running || !enabled() || !navigator.onLine) { onChange && onChange(); return; }
    st.running = true; st.lastError = ""; onChange && onChange();
    try {
      let pend = diff();
      while (pend.length) {
        const batch = pend.slice(0, BATCH);
        const j = await call({ action: "sync", records: batch.map((r) => ({ table: r.table, key: r.key, updated: r.updated, deleted: !!r.deleted, row: r.row })) });
        const okKeys = new Set((j.acks || []).filter((a) => a.ok).map((a) => a.key));
        batch.forEach((r) => { if (okKeys.has(r._k)) S.sync.sent[r._k] = r._json; });
        const bad = (j.acks || []).filter((a) => !a.ok);
        if (bad.length) { st.lastError = "Sebagian data ditolak: " + bad[0].key + " (" + bad[0].error + ")"; break; }
        App.persist();
        pend = pend.slice(BATCH);
      }
      await photos();
      st.lastOk = new Date().toISOString();
    } catch (e) {
      st.lastError = e.message || String(e);
    } finally {
      st.running = false; count(); App.persist(); onChange && onChange();
    }
  }

  async function photos() {
    const list = (S.foto || []).filter((f) => !f.remote && f.status !== "COMPLETE" && f.status !== "NEEDS_ATTENTION");
    for (const f of list) {
      if (f.nextTry && Date.now() < f.nextTry) continue;
      const blob = await Store.fotoGet(f.id);
      if (!blob) { f.status = "NEEDS_ATTENTION"; f.lastError = "File foto tidak ada di HP"; continue; }
      try {
        f.status = "UPLOADING"; onChange && onChange();
        const j = await call({ action: "photo", mediaId: f.id.length >= 8 ? f.id : (f.id + "00000000").slice(0, 8), fileName: f.nama, mimeType: blob.type || "image/jpeg", eventId: f.ev, lokasi: f.lok, jenis: f.jenis, jam: f.jam, lat: f.lat, lon: f.lon, base64: await b64(blob) });
        f.status = "COMPLETE"; f.fileId = j.fileId; f.link = j.link; f.lastError = ""; f.attempts = 0;
      } catch (e) {
        if (e.code === "BAD_PIN" || e.code === "PIN_LOCKED") { f.status = "RETRY_WAIT"; throw e; }
        f.attempts = (f.attempts || 0) + 1; f.lastError = e.message;
        f.status = f.attempts >= 8 ? "NEEDS_ATTENTION" : "RETRY_WAIT";
        f.nextTry = Date.now() + Math.min(600000, 10000 * 2 ** f.attempts);
      }
      App.persist();
    }
  }
  function b64(blob) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = () => rej(r.error); r.readAsDataURL(blob); }); }

  async function test() { return call({ action: "auth" }); }
  function retryPhoto(id) { const f = S.foto.find((x) => x.id === id); if (f) { f.status = "QUEUED"; f.attempts = 0; f.nextTry = 0; f.lastError = ""; App.persist(); schedule(0); } }
  function forget(prefixTest) { Object.keys(S.sync.sent).forEach((k) => { if (prefixTest(k)) delete S.sync.sent[k]; }); }

  return { init, setState, schedule, run, test, retryPhoto, forget, status: st, count, enabled };
})();

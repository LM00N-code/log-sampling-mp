/* Sinkronisasi ke Google Apps Script.
   - Data: dibandingkan dengan versi terakhir yang diterima server; yang berubah dikirim (upsert per kunci).
   - Foto: antrean sendiri dengan percobaan ulang bertahap.
   Status data dan foto terpisah: data terkirim tidak berarti foto terkirim. */
"use strict";
const Sync = (() => {
  const BATCH = 40, DELETABLE = ["insiden", "kecepatan"];
  const st = { running: false, lastOk: null, lastError: "", pendingData: 0, pendingFoto: 0, failedFoto: 0, log: [] };
  function log(level, msg) { st.log.unshift({ t: new Date().toISOString(), level, msg }); st.log.length = Math.min(st.log.length, 60); }
  let timer = null, S = null, getRecords = null, onChange = null, lastCfg = 0;

  function init(state, recordsFn, changeFn) {
    S = state; getRecords = recordsFn; onChange = changeFn;
    if (!S.sync) S.sync = { sent: {} };
    window.addEventListener("online", () => schedule(500));
    setInterval(() => schedule(0), 30000);
    count();
  }
  function setState(state) { S = state; if (!S.sync) S.sync = { sent: {} }; count(); }
  function endpoint() { return (S && (S.settings.endpoint || (window.CONFIG && CONFIG.SERVER_URL))) || ""; }
  function enabled() { return !!(S && endpoint() && S.settings.project && S.settings.pin); }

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
    st.pendingFoto = f.filter((x) => x.status !== "COMPLETE" && x.status !== "LOCAL_ONLY").length;
    st.failedFoto = f.filter((x) => x.status === "NEEDS_ATTENTION").length;
  }
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(run, ms == null ? 3000 : ms); }

  const MSG = {
    BAD_LOGIN: "ID proyek atau PIN salah", LOCKED: "Terlalu sering salah. Coba lagi 15 menit", HOST_ONLY: "Hanya host yang boleh mengubah pengaturan",
    PHOTO_DISABLED: "Upload foto dimatikan host", VIDEO_DISABLED: "Upload video dimatikan host", VIDEO_TOO_LARGE: "Video melebihi batas ukuran dari host",
    BAD_ID: "ID proyek 3–24 karakter: huruf besar, angka, atau tanda hubung", ID_TAKEN: "ID proyek sudah dipakai", NO_NAME: "Nama proyek wajib diisi",
    BAD_PIN_FORMAT: "PIN 4–20 karakter huruf/angka", SAME_PIN: "PIN tim dan PIN host harus berbeda", BAD_FOLDER_LINK: "Link folder Google Drive tidak dikenali",
    NO_FOLDER_ACCESS: "Server tidak bisa menulis ke folder itu", SERVER_FULL: "Server penuh, hubungi pengelola", TOO_MANY_CREATES: "Terlalu banyak percobaan membuat proyek. Coba lagi 1 jam",
    BAD_LINK: "Link harus diawali https://", BAD_MAX: "Batas video 50–4096 MB", BAD_ORIGIN: "Alamat aplikasi tidak diizinkan server", BAD_LOKASI: "Daftar lokasi tidak valid (kode unik 1–8 huruf/angka, maks 12)", BAD_TIM: "Daftar nama tidak valid", BAD_TEMPLATE: "Template tidak valid atau terlalu besar", BAD_EVENTS: "Daftar event tidak valid", BAD_CONFIRM_PIN: "PIN host salah", PROJECT_DELETED: "Proyek ini sudah dihapus host",
  };
  async function call(body, ep) {
    const url = ep || endpoint();
    if (!url) throw new Error("Alamat server belum diatur");
    const res = await fetch(url, {
      method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, redirect: "follow",
      body: JSON.stringify(Object.assign({ projectId: S.settings.project && S.settings.project.id, pin: S.settings.pin, deviceId: S.settings.device, appVersion: APP_VERSION }, body)),
    });
    const text = await res.text();
    let j; try { j = JSON.parse(text); } catch (e) { throw new Error("Respons server bukan JSON (HTTP " + res.status + ")"); }
    if (!j.ok && j.error) {
      if (j.error === "PROJECT_DELETED" && App.onProjectDeleted) setTimeout(App.onProjectDeleted, 0);
      const msg = j.error === "SERVER_ERROR" ? "Error server: " + (j.message || "") : MSG[j.error] || j.error;
      const err = new Error(msg); err.code = j.error; err.data = j; throw err;
    }
    return j;
  }

  async function run() {
    count();
    if (st.running || !enabled() || !navigator.onLine) { onChange && onChange(); return; }
    st.running = true; st.lastError = ""; onChange && onChange();
    try {
      if (Date.now() - lastCfg > 60000) await refresh();
      let pend = diff();
      while (pend.length) {
        const batch = pend.slice(0, BATCH);
        const j = await call({ action: "sync", records: batch.map((r) => ({ table: r.table, key: r.key, updated: r.updated, deleted: !!r.deleted, row: r.row })) });
        const okKeys = new Set((j.acks || []).filter((a) => a.ok).map((a) => a.key));
        batch.forEach((r) => { if (okKeys.has(r._k)) S.sync.sent[r._k] = r._json; });
        const bad = (j.acks || []).filter((a) => !a.ok);
        if (okKeys.size) log("ok", okKeys.size + " data terkirim");
        if (bad.length) { st.lastError = "Sebagian data ditolak: " + bad[0].key + " (" + bad[0].error + ")"; log("err", st.lastError); break; }
        App.persist();
        pend = pend.slice(BATCH);
      }
      await photos();
      st.lastOk = new Date().toISOString();
    } catch (e) {
      st.lastError = e.message || String(e); log("err", st.lastError);
    } finally {
      st.running = false; count(); App.persist(); onChange && onChange();
    }
  }

  async function photos() {
    const allowed = !!(S.settings.project && S.settings.project.izin_foto);
    (S.foto || []).forEach((f) => { if (!f.remote && f.status !== "COMPLETE") { if (!allowed) f.status = "LOCAL_ONLY"; else if (f.status === "LOCAL_ONLY") f.status = "QUEUED"; } });
    if (!allowed) return;
    const list = (S.foto || []).filter((f) => !f.remote && f.status !== "COMPLETE" && f.status !== "NEEDS_ATTENTION" && f.status !== "LOCAL_ONLY");
    for (const f of list) {
      if (f.nextTry && Date.now() < f.nextTry) continue;
      const blob = await Store.fotoGet(f.id);
      if (!blob) { f.status = "NEEDS_ATTENTION"; f.lastError = "File foto tidak ada di HP"; continue; }
      try {
        f.status = "UPLOADING"; onChange && onChange();
        const j = await call({ action: "photo", mediaId: f.id.length >= 8 ? f.id : (f.id + "00000000").slice(0, 8), fileName: f.nama, mimeType: blob.type || "image/jpeg", eventId: f.ev, lokasi: f.lok, jenis: f.jenis, jam: f.jam, lat: f.lat, lon: f.lon, base64: await b64(blob) });
        f.status = "COMPLETE"; f.fileId = j.fileId; f.link = j.link; f.lastError = ""; f.attempts = 0; log("ok", "Foto terkirim: " + f.nama);
      } catch (e) {
        if (e.code === "BAD_LOGIN" || e.code === "LOCKED") { f.status = "RETRY_WAIT"; throw e; }
        if (e.code === "PHOTO_DISABLED") { f.status = "LOCAL_ONLY"; if (S.settings.project) S.settings.project.izin_foto = false; App.persist(); return; }
        f.attempts = (f.attempts || 0) + 1; f.lastError = e.message; log("warn", "Foto gagal (" + f.attempts + "×): " + f.nama + " — " + e.message);
        f.status = f.attempts >= 8 ? "NEEDS_ATTENTION" : "RETRY_WAIT";
        f.nextTry = Date.now() + Math.min(600000, 10000 * 2 ** f.attempts);
      }
      App.persist();
    }
  }
  function b64(blob) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = () => rej(r.error); r.readAsDataURL(blob); }); }

  function applyProject(j) { const sig = (p) => JSON.stringify((p || {}).events || null) + JSON.stringify((p || {}).template || null) + JSON.stringify((p || {}).hapus || null); const before = sig(S.settings.project); S.settings.project = j.project; S.settings.project.role = j.role; lastCfg = Date.now(); App.persist(); if (before !== sig(j.project) && App.onProject) App.onProject(); }
  async function refresh() { const j = await call({ action: "auth" }); applyProject(j); return j; }
  async function test() { return refresh(); }
  async function login(id, pin) {
    const j = await call({ action: "auth", projectId: id.trim().toUpperCase(), pin });
    S.settings.pin = pin; applyProject(j); schedule(0); return j;
  }
  async function create(form) {
    const j = await call({ action: "createProject", projectId: form.id.trim().toUpperCase(), nama: form.nama, pinTim: form.pinTim, pinHost: form.pinHost, folderUrl: form.folderUrl });
    S.settings.pin = form.pinHost; applyProject(j); schedule(0); return j;
  }
  async function updateConfig(changes) { const j = await call({ action: "updateConfig", changes }); applyProject(j); return j; }
  function retryPhoto(id) { const f = S.foto.find((x) => x.id === id); if (f) { f.status = "QUEUED"; f.attempts = 0; f.nextTry = 0; f.lastError = ""; App.persist(); schedule(0); } }
  function forget(prefixTest) { Object.keys(S.sync.sent).forEach((k) => { if (prefixTest(k)) delete S.sync.sent[k]; }); }

  return { log, init, setState, schedule, run, test, login, create, updateConfig, refresh, call, endpoint, retryPhoto, forget, status: st, count, enabled };
})();

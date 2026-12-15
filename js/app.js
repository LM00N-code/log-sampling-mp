"use strict";
/* ================= Konstanta ================= */
const APP_VERSION = "0.8.0";
const DEFAULT_LOKS = [{ kode: "LLT", titik: "JND03 (Jl. Juanda)", kontrol: false }, { kode: "LLR", titik: "Jl D", kontrol: false }, { kode: "K", titik: "Jl 7", kontrol: true }];
const BASE_IV = ["T05", "T10", "T15", "T20"];
const FT_IV = ["T30", "T40", "T55", "T70"];
const OPS = {
  jenis: ["Reguler", "FT-LLT", "FT-LLR"],
  hujan: ["Ringan", "Sedang", "Lebat"],
  statusEvent: ["Berjalan", "Lengkap", "Tidak lengkap", "Batal"],
  aliran: ["Normal", "Ada genangan", "Ada air dari sumber lain", "Aliran berubah"],
  kondLok: ["Debu/pasir", "Sampah", "Baru disapu", "Konstruksi", "Kendaraan parkir", "Daun/vegetasi"],
  traffic: ["Lancar", "Padat", "Macet"],
  catch: ["VALID", "REVISI", "TIDAK LAYAK"],
  video: ["Belum dipindah", "Sudah di folder dosen", "Terunggah lewat aplikasi"],
  alat: ["Scoop stainless", "Corong stainless", "Gayung", "Lainnya"],
  insiden: ["Botol jatuh", "Botol pecah/bocor", "Botol terbuka lama", "Label lepas/luntur", "Botol cadangan dipakai", "Ganti sarung tangan", "Volume kurang", "Lainnya"],
  foto: ["Lokasi sebelum", "Lokasi saat", "Lokasi sesudah", "Arah aliran/catchment", "Botol & label", "Log sheet", "Insiden", "Lainnya"],
  kend: ["MC", "LV", "HV", "O"],
};
function kendList() { return tpl().kendaraan; }
function kendName(k) { const x = kendList().find((y) => y.k === k) || DEFAULT_TEMPLATE.kendaraan.find((y) => y.k === k); return x ? x.nama : k; }
function kendC(k) { const x = kendList().find((y) => y.k === k); return x ? x.c : 7; }
const FOTO_STATUS = { LOCAL_ONLY: "hanya di HP", QUEUED: "menunggu", UPLOADING: "mengirim…", RETRY_WAIT: "dicoba lagi", COMPLETE: "terkirim", NEEDS_ATTENTION: "perlu dicek" };

/* ================= State ================= */
function uid() { return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).replace(/-/g, "").slice(0, 24); }
function defaultState() {
  return {
    v: 2,
    settings: {
      cur: { ev: "", lok: "LLT" },
      titik: { LLT: "JND03 (Jl. Juanda)", LLR: "Jl D", K: "Jl 7" },
      jarak: { LLT: 20, LLR: 20 },
      ahLok: "LLR", nama: [], bunyi: true, getar: true, wake: true, getarTally: 60, bunyiTally: false,
      device: "HP-" + Math.random().toString(36).slice(2, 6).toUpperCase(),
      endpoint: "", pin: "", project: null, localMode: false,
    },
    events: {}, lokasi: {}, fb: {}, ah: {}, insiden: [], foto: [], traffic: {}, jadwal: {}, sync: { sent: {} }, videoUploads: {},
  };
}
let S = defaultState();
let tab = "lapangan";
const App = { onProjectDeleted: async () => { const p = S.settings.project; if (!p) return; const keep = S.settings; S = defaultState(); S.settings.device = keep.device; S.settings.endpoint = keep.endpoint; try { await Store.fotoClear(); } catch (e) {} Sync.setState(S); Store.save(S); tab = "lapangan"; render(); toast(`Proyek ${p.id} sudah dihapus host. Semua datanya juga dihapus dari HP ini.`); }, persist: () => Store.save(S), onProject: () => { if (typeof _tplCache !== "undefined") _tplCache = null; if (!(document.activeElement && document.activeElement.matches("input,textarea,select"))) render(); } };
function save() { Store.save(S); Sync.schedule(); renderHeader(); }

/* ================= Utilitas ================= */
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nowIso = () => new Date().toISOString();
const pad = (n) => String(n).padStart(2, "0");
function fmtT(iso) { if (!iso) return ""; const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; }
function fmtHM(iso) { if (!iso) return ""; const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
function fmtD(iso) { if (!iso) return ""; const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function fmtDur(sec) { sec = Math.max(0, Math.round(sec)); const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60; return (h ? h + ":" + pad(m) : pad(m)) + ":" + pad(s); }
const num = (v) => { if (v === "" || v == null) return null; const n = parseFloat(String(v).replace(",", ".")); return isNaN(n) ? null : n; };
const round = (n, d) => (n == null || isNaN(n) ? null : Math.round(n * 10 ** d) / 10 ** d);
const fmtN = (n, d = 2) => (n == null || isNaN(n) ? "" : String(round(n, d)).replace(".", ","));
const minOf = (code) => parseInt(code.slice(1), 10);
const ago = (iso) => { if (!iso) return "belum"; const s = (Date.now() - new Date(iso)) / 1000; return s < 60 ? "baru saja" : s < 3600 ? Math.round(s / 60) + " mnt lalu" : fmtHM(iso); };
let toastTimer = null;
function toast(msg) {
  let t = document.getElementById("toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; t.setAttribute("role", "status"); t.hidden = true; document.body.appendChild(t); }
  t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; t.textContent = ""; }, 3200);
}
function opts(list, val, blank = true) { return (blank ? `<option value=""></option>` : "") + list.map((o) => `<option ${o === val ? "selected" : ""}>${esc(o)}</option>`).join(""); }
function timeChip(iso, target, edited = false) {
  return iso ? `<button type="button" class="time ${edited ? "edited" : ""}" data-act="edit-time" data-target="${target}" aria-label="Ubah jam ${fmtT(iso)}${edited ? " (diedit)" : ""}">${fmtT(iso)}</button>` : `<span class="time empty">belum</span>`;
}

/* ================= Model ================= */
function curEv() { return S.events[S.settings.cur.ev] || null; }
function curLok() { return S.settings.cur.lok; }
function lokDefs() { const p = S.settings.project; return p && Array.isArray(p.lokasi) && p.lokasi.length ? p.lokasi : S.settings.lokasiList && S.settings.lokasiList.length ? S.settings.lokasiList : DEFAULT_LOKS; }
function lokList() { return lokDefs().map((x) => x.kode); }
function lokInfo(k) { return lokDefs().find((x) => x.kode === k) || { kode: k, titik: (S.settings.titik || {})[k] || "", kontrol: k === "K" }; }
function isKontrol(k) { return !!lokInfo(k).kontrol; }
function videoOn() { return !!tpl().kartu.video; }
function canEditLists() { return !S.settings.project || S.settings.project.role === "host"; }
function teamNames() { const p = S.settings.project; return [...new Set(p ? p.tim || [] : S.settings.nama)].filter(Boolean); }
async function addName(n) {
  const p = S.settings.project;
  if (p) {
    if (p.role !== "host") { toast("Daftar anggota diatur host"); return; }
    if (!(p.tim || []).includes(n)) { try { await Sync.updateConfig({ tim: [...(p.tim || []), n] }); } catch (x) { toast("Gagal menyimpan ke proyek: " + x.message); } }
  } else if (!S.settings.nama.includes(n)) S.settings.nama.push(n);
  save();
}
function petugasOf(L) { if (!Array.isArray(L.petugas)) L.petugas = [...new Set([L.petSampel, L.petData].filter(Boolean))]; return L.petugas; }
function personSelect(bind, val) {
  const names = teamNames(), list = val && !names.includes(val) ? [val, ...names] : names;
  return `<select data-bind="${bind}" data-person="1"><option value=""></option>${list.map((n) => `<option ${n === val ? "selected" : ""}>${esc(n)}</option>`).join("")}${canEditLists() ? `<option value="__new__">+ Nama lain…</option>` : ""}</select>`;
}
function lokKey(ev, lok) { return ev + "-" + lok; }
function isFT(ev, lok) { const e = S.events[ev]; return !!e && e.jenis === "FT-" + lok; }
let evPushTried = false;
function projEventsCanEdit() { const p = S.settings.project; return canEditLists() || !!(p && !Array.isArray(p.events)); }
let creatingEv = "";
function projHapus() { return ((S.settings.project && S.settings.project.hapus) || []).filter((c) => c !== creatingEv); }
function delLocalEvent(c) {
  delete S.events[c]; [S.lokasi, S.fb, S.traffic].forEach((m) => Object.keys(m).forEach((k) => { if (k.startsWith(c + "-")) delete m[k]; })); delete S.ah[c + "-AH"];
  S.insiden = S.insiden.filter((i) => i.ev !== c);
  S.foto.filter((f) => f.ev === c).forEach((f) => Store.fotoDel(f.id).catch(() => {}));
  S.foto = S.foto.filter((f) => f.ev !== c);
  if (S.videoUploads) Object.keys(S.videoUploads).forEach((k) => { if (k.startsWith(c + "-")) delete S.videoUploads[k]; });
  Sync.forget((k) => k.split("|")[1] && k.split("|")[1].startsWith(c + "-") || k === "event|" + c);
  if (S.settings.cur.ev === c) S.settings.cur.ev = Object.keys(S.events).sort().pop() || "";
}
function projEventList() {
  const m = {}; ((S.settings.project && S.settings.project.events) || []).forEach((x) => { if (x && x.code) m[x.code] = x; });
  Object.keys(S.events).forEach((c) => (m[c] = Object.assign({ code: c, jenis: S.events[c].jenis || "Reguler", tanggal: S.events[c].tanggal || "" }, S.events[c].pid ? { id: S.events[c].pid } : {})));
  projHapus().forEach((c) => delete m[c]);
  return Object.keys(m).sort().map((c) => m[c]);
}
async function pushProjEvents() { if (S.settings.project && S.settings.project.role === "host") await Sync.updateConfig({ events: projEventList() }); }
function mergeProjEvents() {
  const pe = S.settings.project && Array.isArray(S.settings.project.events) ? S.settings.project.events : null;
  if (!pe) return;
  const isHost = S.settings.project.role === "host";
  let gone = false;
  projHapus().forEach((c) => { if (S.events[c]) { delLocalEvent(c); gone = true; } });
  if (gone) save();
  if (isHost && !evPushTried && Object.keys(S.events).some((c) => !pe.some((x) => x && x.code === c))) { evPushTried = true; pushProjEvents().catch(() => { evPushTried = false; }); }
  let ch = false;
  pe.forEach((x) => {
    if (!x || !/^E\d{2,3}$/.test(x.code) || projHapus().includes(x.code)) return;
    if (x.id && S.events[x.code] && S.events[x.code].pid !== x.id) { delLocalEvent(x.code); ch = true; }
    const e = S.events[x.code];
    if (!e) { S.events[x.code] = { code: x.code, pid: x.id || undefined, jenis: x.jenis || "Reguler", tanggal: x.tanggal || "", status: "Berjalan", created: nowIso(), updated: nowIso() }; ch = true; }
    else if (!isHost && x.jenis && e.jenis !== x.jenis) { e.jenis = x.jenis; ch = true; }
  });
  if (ch) { if (!S.settings.cur.ev || !S.events[S.settings.cur.ev]) S.settings.cur.ev = pe[pe.length - 1].code; save(); }
}
function nextEventCode() { const pe = ((S.settings.project && S.settings.project.events) || []).map((x) => x.code); let n = 1; while (S.events["E" + pad(n)] || pe.includes("E" + pad(n))) n++; return "E" + pad(n); }
function ivList(ev, lok) {
  const L = S.lokasi[lokKey(ev, lok)];
  const T = tpl();
  let l = T.interval.map((x) => x.kode);
  if (isFT(ev, lok)) l = l.concat(T.intervalFT.filter((c) => !l.includes(c)), (L && L.extra) || []);
  return l;
}
function ensureLok(ev, lok) {
  const k = lokKey(ev, lok);
  if (!S.lokasi[k]) S.lokasi[k] = { id: k, ev, lok, intervals: {}, extra: [], kondLok: [], video: "Belum dipindah", updated: nowIso() };
  const L = S.lokasi[k];
  if (L.upload && !L.video) L.video = L.upload === "Sudah" ? "Sudah di folder dosen" : "Belum dipindah";
  ivList(ev, lok).forEach((c) => { if (!L.intervals[c]) L.intervals[c] = { code: c }; });
  Object.values(L.intervals).forEach((iv) => { if (iv.mp) { iv.botol_MP = true; delete iv.mp; } if (iv.tss) { iv.botol_TSS = true; delete iv.tss; } });
  return L;
}
function ensureFB(ev, lok) { const k = `${ev}-FB-${lok}`; if (!S.fb[k]) S.fb[k] = { id: k, ev, lok, volume: 500, alat: "", updated: nowIso() }; return S.fb[k]; }
function ensureAH(ev) { const k = `${ev}-AH`; if (!S.ah[k]) S.ah[k] = { id: k, ev, lok: collectorLok(), updated: nowIso() }; return S.ah[k]; }
function ensureTraffic(ev, lok) {
  const k = lokKey(ev, lok);
  if (!S.traffic[k]) S.traffic[k] = { id: k, ev, lok, segs: ["0-5", "5-10", "10-15", "15-20"], log: [], speeds: [], jarak: (S.settings.jarak || {})[lok] || S.settings.jarakDefault || 20, updated: nowIso() };
  S.traffic[k].speeds.forEach((x) => { if (!x.id) x.id = uid(); });
  return S.traffic[k];
}
function sampleCode(ev, lok, iv) { return `${ev}-${lok}-${iv}`; }
function videoName(ev, lok) { return isFT(ev, lok) ? `${ev}-${lok}-TRAFFIC-FULL.mp4` : `${ev}-${lok}-TRAFFIC20.mp4`; }
function touch(o) { if (o) { o.updated = nowIso(); o.by = S.settings.device; } }
function targetIso(L, c) { return L.runoffMulai ? new Date(new Date(L.runoffMulai).getTime() + minOf(c) * 60000).toISOString() : ""; }

/* ================= Tabel (sumber tunggal untuk CSV dan sinkronisasi) ================= */
const COLS = {
  event: ["kode_event", "jenis", "tanggal", "jam_hujan_mulai", "jam_hujan_berhenti", "kondisi_hujan", "ADD_hari", "status", "catatan"],
  lokasi: ["kode_lokasi", "kode_event", "lokasi", "titik", "petugas_lapangan", "lintang", "bujur", "akurasi_m", "jam_runoff_mulai", "jam_runoff_berhenti", "kondisi_aliran", "kondisi_permukaan", "kondisi_traffic", "verifikasi_catchment", "ada_kendaraan_kontrol", "nama_file_video", "jam_video_mulai", "jam_video_selesai", "status_video", "link_video", "catatan"],
  interval: ["kode_sampel_MP", "kode_sampel_TSS", "kode_event", "lokasi", "interval", "jam_target", "jam_aktual", "jam_diedit", "pH", "EC_uS_cm", "turbidity_NTU", "V_L", "t_detik", "Q_L_detik", "botol_MP", "botol_TSS", "catatan"],
  field_blank: ["kode", "kode_event", "lokasi", "jam_dibuat", "volume_mL", "alat_dibilas", "catatan"],
  air_hujan: ["kode", "kode_event", "lokasi_collector", "jam_buka", "jam_tutup", "durasi_menit", "volume_aktual_mL", "alat", "diameter_cm", "luas_cm2", "curah_hujan_mm", "intensitas_mm_jam", "catatan"],
  insiden: ["kode_event", "lokasi", "jam", "kode_botol", "kejadian", "tindakan", "perangkat"],
  get traffic_5menit() { return ["kode_lokasi", "kode_event", "lokasi", "segmen_menit", ...kendProj(), "total"]; },
  kecepatan: ["kode_lokasi", "kode_event", "lokasi", "jenis", "jarak_m", "waktu_detik", "kecepatan_km_jam"],
  foto: ["nama_file", "kode_event", "lokasi", "jenis", "jam", "lintang", "bujur", "status_kirim", "link"],
};
/* Curah hujan dari penampung: tinggi hujan (mm) = volume (mL = cm³) / luas mulut (cm²) × 10 */
function rain(a) {
  const d = num(a.diam), v = num(a.volume), luas = d ? Math.PI * (d / 2) ** 2 : null;
  const menit = a.buka && a.tutup ? (new Date(a.tutup) - new Date(a.buka)) / 60000 : null;
  const mm = luas && v != null ? (v / luas) * 10 : null, inten = mm != null && menit ? mm / (menit / 60) : null;
  return { luas, menit: round(menit, 1), mm, inten };
}
function rainText(a) { const r = rain(a); return r.mm == null ? "Curah hujan: isi diameter dan volume" : `Luas ${fmtN(r.luas, 1)} cm² · curah hujan <b>${fmtN(r.mm, 2)} mm</b>${r.inten != null ? ` · intensitas <b>${fmtN(r.inten, 1)} mm/jam</b>` : ""}`; }
function trCodes(T) { const ks = kendProj().slice(); T.log.forEach((x) => { if (!ks.includes(x.k)) ks.push(x.k); }); return ks; }
function trCounts(T) {
  const ks = trCodes(T), c = {}; T.segs.forEach((s) => { c[s] = {}; ks.forEach((k) => (c[s][k] = 0)); });
  T.log.forEach((x) => { if (c[x.seg]) c[x.seg][x.k] += x.d; });
  return c;
}
function kondisiRow(L) {
  const o = {};
  tpl().kondisi.forEach((f) => { const v = L[f.id]; o[f.kolom || f.id] = f.tipe === "multi" ? (Array.isArray(v) ? v.join(", ") : v || "") : f.tipe === "angka" ? num(v) : v; });
  return o;
}
function records() {
  const R = [], add = (table, key, row, updated) => R.push({ table, key, row, updated: updated || "" });
  Object.values(S.events).forEach((e) => add("event", e.code, { kode_event: e.code, jenis: e.jenis, tanggal: e.tanggal, jam_hujan_mulai: fmtT(e.hujanMulai), jam_hujan_berhenti: fmtT(e.hujanBerhenti), kondisi_hujan: e.hujan, ADD_hari: num(e.add), status: e.status, catatan: e.catatan }, e.updated));
  Object.values(S.lokasi).forEach((L) => {
    add("lokasi", L.id, { kode_lokasi: L.id, kode_event: L.ev, lokasi: L.lok, titik: lokInfo(L.lok).titik, petugas_lapangan: petugasOf(L).join(", "), lintang: L.gps ? L.gps.lat : null, bujur: L.gps ? L.gps.lon : null, akurasi_m: L.gps ? L.gps.acc : null, jam_runoff_mulai: fmtT(L.runoffMulai), jam_runoff_berhenti: fmtT(L.runoffBerhenti), ada_kendaraan_kontrol: isKontrol(L.lok) ? (L.adaKendaraan ? "ya" : "tidak") : "", nama_file_video: isKontrol(L.lok) ? "" : videoName(L.ev, L.lok), jam_video_mulai: fmtT(L.vidMulai), jam_video_selesai: fmtT(L.vidSelesai), status_video: isKontrol(L.lok) ? "" : L.video, link_video: L.link, ...kondisiRow(L) }, L.updated);
    ivList(L.ev, L.lok).forEach((c) => {
      const x = L.intervals[c] || {}, q = num(x.V) && num(x.t) ? num(x.V) / num(x.t) : null, code = sampleCode(L.ev, L.lok, c), T = tpl();
      const row = { kode_sampel: code };
      T.botol.forEach((b) => (row["kode_sampel_" + b] = b === "MP" ? code : code + "-" + b));
      Object.assign(row, { kode_event: L.ev, lokasi: L.lok, interval: c, jam_target: fmtT(targetIso(L, c)), jam_aktual: fmtT(x.aktual), jam_diedit: x.aktualEdit ? "ya" : "" });
      fieldsFor(c).forEach((f) => (row[f.kolom || f.id] = f.tipe === "angka" ? num(x[f.id]) : x[f.id]));
      if (hasDebit(c)) row.Q_L_detik = round(q, 5);
      T.botol.forEach((b) => (row["botol_" + b] = x["botol_" + b] ? "ya" : ""));
      add("interval", code, row, L.updated);
    });
  });
  Object.values(S.fb).forEach((f) => add("field_blank", f.id, { kode: f.id, kode_event: f.ev, lokasi: f.lok, jam_dibuat: fmtT(f.jam), volume_mL: num(f.volume), alat_dibilas: f.alat, catatan: f.catatan }, f.updated));
  Object.values(S.ah).filter((a) => a.buka || a.volume || a.catatan).forEach((a) => add("air_hujan", a.id, { kode: a.id, kode_event: a.ev, lokasi_collector: a.lok, jam_buka: fmtT(a.buka), jam_tutup: fmtT(a.tutup), durasi_menit: rain(a).menit, volume_aktual_mL: num(a.volume), alat: a.alat, diameter_cm: num(a.diam), luas_cm2: round(rain(a).luas, 2), curah_hujan_mm: round(rain(a).mm, 2), intensitas_mm_jam: round(rain(a).inten, 2), catatan: a.catatan }, a.updated));
  S.insiden.forEach((i) => add("insiden", i.id, { kode_event: i.ev, lokasi: i.lok, jam: fmtT(i.jam), kode_botol: i.kode, kejadian: i.jenis, tindakan: i.tindakan, perangkat: i.by }, i.jam));
  Object.values(S.traffic).forEach((T) => {
    const C = trCounts(T);
    const did = {}; T.log.forEach((x) => (did[x.k] = true)); const codes = trCodes(T), all = kendProj().every((k) => did[k]);
    T.segs.forEach((s) => { const row = { kode_lokasi: T.id, kode_event: T.ev, lokasi: T.lok, segmen_menit: s }; codes.forEach((k) => (row[k] = did[k] ? C[s][k] : "")); row.total = all ? codes.reduce((x, k) => x + C[s][k], 0) : ""; add("traffic_5menit", T.id + "|" + s, row, T.updated); });
    T.speeds.forEach((x) => add("kecepatan", x.id || uid(), { kode_lokasi: T.id, kode_event: T.ev, lokasi: T.lok, jenis: x.k, jarak_m: round(x.jarak, 2), waktu_detik: round(x.det, 2), kecepatan_km_jam: round(x.kmh, 1) }, T.updated));
  });
  return R;
}
function tables() {
  const T = {}, rows = {}; Object.keys(COLS).forEach((k) => (rows[k] = []));
  records().forEach((r) => rows[r.table].push(r.row));
  Object.keys(rows).filter((k) => k !== "foto").forEach((k) => {
    const head = [...COLS[k].filter((c) => rows[k].some((r) => c in r) || !rows[k].length)];
    rows[k].forEach((r) => Object.keys(r).forEach((c) => { if (!head.includes(c)) head.push(c); }));
    T[k] = [head, ...rows[k].map((r) => head.map((c) => r[c]))];
  });
  T.foto = [COLS.foto];
  S.foto.forEach((f) => T.foto.push([f.nama, f.ev, f.lok, f.jenis, fmtT(f.jam), f.lat ?? "", f.lon ?? "", FOTO_STATUS[f.status] || f.status || "", f.link || ""]));
  return T;
}
function toCSV(rows) {
  return "﻿" + rows.map((r) => r.map((v) => { v = typeof v === "number" ? String(v).replace(".", ",") : String(v ?? ""); return /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }).join(";")).join("\r\n");
}

/* ================= Suara, getar, layar ================= */
let actx = null;
function unlockAudio() { try { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === "suspended") actx.resume(); } catch (e) {} }
function beep(n = 1, f = 880) {
  if (!S.settings.bunyi || !actx) return;
  for (let i = 0; i < n; i++) {
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + i * 0.35;
    o.frequency.value = f; o.connect(g); g.connect(actx.destination);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.start(t); o.stop(t + 0.3);
  }
}
const canVibrate = typeof navigator.vibrate === "function";
const noVibrateNote = () => canVibrate ? "" : `<p class="muted" style="margin:6px 0 0">Browser ini tidak mendukung getar (Safari/iPhone dan beberapa browser bawaan HP seperti Mi Browser). Di Android pakai Chrome; di iPhone hanya bunyi yang tersedia.</p>`;
function vib(p) { try { return canVibrate ? navigator.vibrate(p) : false; } catch (e) { return false; } }
function buzz(p) { if (S.settings.getar) vib(p); }
function tallyFeedback(el) {
  const ms = +S.settings.getarTally || 0;
  if (ms) vib(ms);
  if (S.settings.bunyiTally && actx) { const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime; o.frequency.value = 1200; o.connect(g); g.connect(actx.destination); g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06); o.start(t); o.stop(t + 0.07); }
  el.animate([{ transform: "scale(0.92)", filter: "brightness(1.5)" }, { transform: "scale(1)", filter: "brightness(1)" }], { duration: 160 });
}
let wakeLock = null;
async function wantWake(on) {
  try {
    if (on && S.settings.wake && "wakeLock" in navigator && !wakeLock && document.visibilityState === "visible") { wakeLock = await navigator.wakeLock.request("screen"); wakeLock.addEventListener("release", () => (wakeLock = null)); }
    else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) {}
}

/* ================= GPS ================= */
let lastFix = null;
function getGPS() {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error("Browser tidak mendukung GPS"));
    navigator.geolocation.getCurrentPosition(
      (p) => { lastFix = { lat: p.coords.latitude, lon: p.coords.longitude, acc: Math.round(p.coords.accuracy), t: nowIso() }; res(lastFix); },
      (e) => rej(new Error(e.code === 1 ? "Izin lokasi ditolak" : "GPS gagal: " + e.message)),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  });
}

/* ================= Foto ================= */
function canvasJpeg(src, w, h, max) {
  const s = Math.min(1, max / Math.max(w, h)), c = document.createElement("canvas");
  c.width = Math.round(w * s); c.height = Math.round(h * s); c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Gagal memproses foto"))), "image/jpeg", 0.82));
}
function viaImage(blob, max) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(blob);
    img.onload = () => { canvasJpeg(img, img.width, img.height, max).then(res, rej).finally(() => URL.revokeObjectURL(url)); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("decode gagal")); };
    img.src = url;
  });
}
async function processPhoto(file, max = 1600) {
  // Isi file dibaca SEGERA saat dipilih: di Android, izin baca file galeri bisa hilang bila dibaca belakangan.
  const copy = new Blob([await file.arrayBuffer()], { type: file.type || "image/jpeg" });
  try { return await viaImage(copy, max); } catch (e) {}
  try { const bmp = await createImageBitmap(copy); const out = await canvasJpeg(bmp, bmp.width, bmp.height, max); bmp.close && bmp.close(); return out; } catch (e) {}
  if (copy.size <= 8 * 1048576 && /^image\/(jpeg|png|webp|heic|heif)$/.test(copy.type)) return copy;
  throw new Error(`Foto tidak bisa diproses (tipe "${file.type || "?"}")`);
}
let pendingFoto = null;

/* ================= Header ================= */
function renderHeader() {
  const sel = $("#selEvent"), codes = Object.keys(S.events).sort();
  sel.innerHTML = codes.length ? codes.map((c) => `<option ${c === S.settings.cur.ev ? "selected" : ""}>${c}</option>`).join("") : `<option value="">(belum ada)</option>`;
  $("#selLok").innerHTML = lokList().map((l) => `<option ${l === curLok() ? "selected" : ""}>${esc(l)}</option>`).join("");
  const st = Sync.status, on = Sync.enabled(), pj = S.settings.project;
  // Satu indikator: merah = gangguan, kuning = proses/menunggu/offline, hijau = terkirim, abu = mode lokal
  const fotoOn = !(pj && !pj.izin_foto);
  let dot, label;
  if (!Store.status.ok) { dot = "r"; label = "Gangguan"; }
  else if (!on) { dot = "x"; label = pj ? "Belum tersambung" : "Mode lokal"; }
  else if ((st.lastError && navigator.onLine) || st.failedFoto) { dot = "r"; label = "Gangguan"; }
  else if (st.running || !navigator.onLine || st.pendingData || (fotoOn && st.pendingFoto)) { dot = "y"; label = !navigator.onLine ? "Offline" : st.running ? "Mengirim" : "Menunggu"; }
  else { dot = "g"; label = "Terkirim"; }
  const projTxt = pj ? esc(pj.id) + (pj.role === "host" ? " · host" : "") : "lokal";
  $("#modeTxt").innerHTML = `<div class="sync"><span>${projTxt}</span><button class="dotchip" data-act="show-log"><i class="dot ${dot}"></i>${label}</button></div>`;
  $("#navProj").textContent = (pj ? pj.nama + " · " + pj.id : "Mode lokal");
  $("#navStatus").innerHTML = `<button class="dotchip" data-act="show-log" style="color:var(--tx)"><i class="dot ${dot}"></i>${label}</button><span class="code" style="color:var(--mut)">${esc(S.settings.device)}</span>`;
  const TITLES = { lapangan: "Lapangan", event: "Event", traffic: "Counting", jadwal: "Jadwal", pantau: "Pantau", setelan: "Setelan" };
  const ev = S.settings.cur.ev;
  $("#ctx").innerHTML = `<span class="t">${TITLES[tab] || ""}</span>${ev && (tab === "lapangan" || tab === "traffic") ? `<span class="s">/</span><span class="e">${esc(ev)} · ${esc(curLok())}</span>${lokInfo(curLok()).titik ? `<span class="pill">${esc(lokInfo(curLok()).titik)}</span>` : ""}` : ""}`;
  const dark = document.documentElement.dataset.theme === "dark";
  $("#themeBtn").innerHTML = ic(dark ? "light_mode" : "dark_mode", "sm");
  const isHost = !!(S.settings.project && S.settings.project.role === "host");
  $("#navPantau").hidden = !isHost; if (tab === "pantau" && !isHost) tab = "lapangan";
  document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
  document.documentElement.style.setProperty("--hh", document.querySelector("header").offsetHeight + "px");
}

/* ================= Tab: Lapangan ================= */
function fieldInput(f, bind, val, extra) {
  if (f.tipe === "pilihan") return `<select data-bind="${bind}">${opts(f.opsi || [], val)}</select>`;
  if (f.tipe === "teks") return `<input data-bind="${bind}" value="${esc(val)}">`;
  const inp = `<input inputmode="decimal" data-bind="${bind}" value="${esc(val)}">`;
  return extra ? `<div style="display:flex;gap:4px">${inp}${extra}</div>` : inp;
}
function renderLapangan() {
  const e = curEv();
  if (!e) return projEventsCanEdit() ? `<div class="card empty">Belum ada event<br><br><button class="pri" data-act="new-event">Buat event</button></div>` : `<div class="card empty">Belum ada event. Event dibuat oleh host.</div>`;
  const T = tpl(), K = T.kartu;
  const lok = curLok(), L = ensureLok(e.code, lok), fb = ensureFB(e.code, lok), ft = isFT(e.code, lok);
  const collector = collectorLok(), holdAH = K.airHujan && collector === lok, ah = ensureAH(e.code), list = ivList(e.code, lok), pj = S.settings.project || {};
  const nextIv = list.find((c) => !L.intervals[c].aktual);
  let h = "";
  if (!Sync.enabled()) h += `<div class="banner">Mode lokal — data hanya di HP ini.</div>`;
  h += `<div class="card"><h2>${esc(e.code)} · ${lok} ${ft ? '<span class="pill warn">FULL-TIME</span>' : ""}</h2>
    <label>Petugas lapangan</label>${(() => { const sel = petugasOf(L), all = [...new Set([...teamNames(), ...sel])];
      return `<div class="chips petchips" role="group" aria-label="Petugas lapangan">${all.map((n) => `<button data-act="pet-toggle" data-n="${esc(n)}" class="${sel.includes(n) ? "on" : ""}" aria-pressed="${sel.includes(n)}">${sel.includes(n) ? ic("check_circle", "sm") : ""}${esc(n)}</button>`).join("")}${canEditLists() ? `<button data-act="pet-new">${ic("add", "sm")}Nama lain</button>` : ""}</div>${all.length ? "" : `<p class="muted" style="margin:4px 0 0">Belum ada nama tim.</p>`}`; })()}
    <div class="btnrow" style="padding-top:12px;border-top:1px solid var(--bd)"><div class="muted code" style="flex:2">${L.gps ? `${L.gps.lat.toFixed(6)}, ${L.gps.lon.toFixed(6)} ±${L.gps.acc} m` : "GPS belum diambil"}</div><button data-act="gps">${ic("my_location", "sm")}Ambil GPS</button></div>
  </div>`;
  h += `<div class="card"><h2>Sampling<span class="mono muted" style="margin-left:auto;font-weight:500" id="runoffClock">${L.runoffMulai ? fmtDur(((L.runoffBerhenti ? new Date(L.runoffBerhenti) : Date.now()) - new Date(L.runoffMulai)) / 1000) : "00:00"}</span></h2>`;
  if (!L.runoffMulai) h += `<button class="ok big" data-act="runoff-start">${ic("play_arrow")}Mulai sampling</button>`;
  else h += `<div class="btnrow"><div>Mulai ${timeChip(L.runoffMulai, "lokasi:" + L.id + ":runoffMulai", L.runoffMulaiEdit)}</div><div>Berhenti ${L.runoffBerhenti ? timeChip(L.runoffBerhenti, "lokasi:" + L.id + ":runoffBerhenti", L.runoffBerhentiEdit) : `<button class="sm" data-act="stamp" data-target="lokasi:${L.id}:runoffBerhenti">Berhenti</button>`}</div></div>`;
  h += `</div>`;
  if (K.fieldBlank) h += `<div class="card"><h2>Field blank</h2>
    <div class="grid3">
      <div><label>Jam dibuat</label>${fb.jam ? timeChip(fb.jam, "fb:" + fb.id + ":jam", fb.jamEdit) : `<button class="sm" data-act="stamp" data-target="fb:${fb.id}:jam">Catat jam</button>`}</div>
      <div><label>Volume (mL)</label><input inputmode="decimal" data-bind="fb:${fb.id}:volume" value="${esc(fb.volume)}"></div>
      <div><label>Alat dibilas</label><select data-bind="fb:${fb.id}:alat">${opts(T.alatFB, fb.alat)}</select></div>
    </div>
    <label style="margin-top:8px">Catatan</label><input data-bind="fb:${fb.id}:catatan" value="${esc(fb.catatan)}">
  </div>`;
  if (holdAH) {
    const rem = ah.buka && !ah.tutup ? 1200 - (Date.now() - new Date(ah.buka)) / 1000 : null;
    if (ah.alat == null && S.settings.alatHujan) ah.alat = S.settings.alatHujan;
    if (ah.diam == null && S.settings.diamHujan) ah.diam = S.settings.diamHujan;
    h += `<div class="card"><h2>Air hujan${K.curahHujan ? " & curah hujan" : ""}</h2>
      <div class="grid">
        <div><label>Jam buka</label>${ah.buka ? timeChip(ah.buka, "ah:" + ah.id + ":buka", ah.bukaEdit) : `<button class="sm ok" data-act="ah-open">Buka penampung</button>`}</div>
        <div><label>Jam tutup ${rem != null ? `<span class="pill ${rem <= 0 ? "bad" : ""}" id="ahRem">${rem > 0 ? "sisa " + fmtDur(rem) : "waktunya tutup!"}</span>` : ""}</label>${ah.tutup ? timeChip(ah.tutup, "ah:" + ah.id + ":tutup", ah.tutupEdit) : `<button class="sm" data-act="stamp" data-target="ah:${ah.id}:tutup" ${ah.buka ? "" : "disabled"}>Tutup penampung</button>`}</div>
        <div><label>Volume tertampung (mL)</label><input inputmode="decimal" data-bind="ah:${ah.id}:volume" value="${esc(ah.volume)}"></div>
        ${K.curahHujan ? `<div><label>Alat penampung</label><input data-bind="ah:${ah.id}:alat" value="${esc(ah.alat)}"></div>
        <div><label>Diameter mulut (cm)</label><input inputmode="decimal" data-bind="ah:${ah.id}:diam" value="${esc(ah.diam)}"></div>` : ""}
        <div><label>Catatan</label><input data-bind="ah:${ah.id}:catatan" value="${esc(ah.catatan)}"></div>
      </div>
      ${K.curahHujan ? `<p class="muted" id="ahCalc" style="margin-top:8px">${rainText(ah)}</p>` : ""}</div>`;
  } else if (K.airHujan) {
    h += `<div class="card"><h2>Air hujan${K.curahHujan ? " & curah hujan" : ""}</h2><p class="muted">Dicatat di lokasi ${esc(collector)}.</p></div>`;
  }
  h += "<!--SPLIT-->";
  h += `<div class="ivsec-head"><h2>Sampel per interval <span class="pill mono">${list.length} interval</span></h2>
    <div class="ivjump" role="group" aria-label="Lompat ke interval">${list.map((c) => { const d = L.intervals[c].aktual, n = c === nextIv; return `<button type="button" data-act="iv-jump" data-iv="${c}" class="${d ? "done" : n ? "next" : ""}" aria-label="${c}${d ? ", sudah diambil" : n ? ", berikutnya" : ""}">${d ? ic("check_circle", "xs") : ""}${c}</button>`; }).join("")}</div></div>`;
  list.forEach((c) => {
    const iv = L.intervals[c], tgt = targetIso(L, c), fs = fieldsFor(c), deb = hasDebit(c);
    const isNext = c === nextIv, open = iv.aktual || isNext || ivOpen.has(L.id + c);
    const st = iv.aktual ? "Diambil" : tgt ? "Target " + fmtHM(tgt) : isNext ? "Berikutnya" : "Menunggu";
    if (!open) { h += `<div class="ivrow" id="iv-${c}"><div class="l"><b>${c}</b><span class="muted">Menit ke-${minOf(c)} · ${st}</span></div><button class="sm" data-act="iv-open" data-iv="${c}">Buka</button></div>`; return; }
    const q = deb && num(iv.V) && num(iv.t) ? num(iv.V) / num(iv.t) : null;
    h += `<div class="iv ${iv.aktual ? "done" : ""} ${isNext && L.runoffMulai ? "next" : ""}" id="iv-${c}">
      <div class="ivhead"><div class="l"><b>${c}</b><span class="st">Menit ke-${minOf(c)} · ${st}</span></div>
        ${iv.aktual ? timeChip(iv.aktual, `iv:${L.id}:${c}:aktual`, iv.aktualEdit) : `<button class="tonal" data-act="take" data-iv="${c}" ${L.runoffMulai ? "" : "disabled"}>${ic("check_circle", "sm")}Ambil</button>`}</div>
      ${T.botol.length ? `<div class="botols">${T.botol.map((b) => `<label class="chk"><input type="checkbox" data-bind="iv:${L.id}:${c}:botol_${b}" ${iv["botol_" + b] ? "checked" : ""}>Botol ${esc(b)}</label>`).join("")}</div>` : ""}
      <div class="grid3">${fs.filter((f) => f.tipe !== "teks").map((f) => {
        const swOn = f.stopwatch && sw && sw.key === L.id + ":" + c + ":" + f.id;
        const extra = f.stopwatch ? `<button class="${swOn ? "bad" : ""}" data-act="sw" data-iv="${c}" data-f="${esc(f.id)}">${swOn ? "Stop" : "Ukur"}</button>` : "";
        return `<div><label>${esc(f.label)}</label>${fieldInput(f, `iv:${L.id}:${c}:${f.id}`, iv[f.id], extra)}</div>`;
      }).join("")}${deb ? `<div><label>Q (L/detik)</label><input readonly placeholder="—" value="${q != null ? fmtN(q, 4) : ""}" id="q-${c}"></div>` : ""}</div>
      ${fs.filter((f) => f.tipe === "teks").map((f) => `<div><label>${esc(f.label)}</label>${fieldInput(f, `iv:${L.id}:${c}:${f.id}`, iv[f.id])}</div>`).join("")}
    </div>`;
  });
  if (ft) h += `<button data-act="add-iv">${ic("add", "sm")}${T.ftTambah} menit</button>`;
  if (K.kondisi && T.kondisi.length) {
    h += `<div class="card"><h2>Kondisi lokasi</h2>`;
    const singles = T.kondisi.filter((f) => f.tipe === "pilihan" || f.tipe === "angka");
    if (singles.length) h += `<div class="grid">${singles.map((f) => `<div><label>${esc(f.label)}</label>${fieldInput(f, `lokasi:${L.id}:${f.id}`, L[f.id])}</div>`).join("")}</div>`;
    T.kondisi.filter((f) => f.tipe === "multi").forEach((f) => {
      const cur = Array.isArray(L[f.id]) ? L[f.id] : [];
      h += `<h3>${esc(f.label)}</h3><div class="grid">${(f.opsi || []).map((k) => `<label class="chk"><input type="checkbox" data-act="kond" data-fid="${esc(f.id)}" value="${esc(k)}" ${cur.includes(k) ? "checked" : ""}>${esc(k)}</label>`).join("")}</div>`;
    });
    T.kondisi.filter((f) => f.tipe === "teks").forEach((f) => { h += `<label style="margin-top:8px">${esc(f.label)}</label><textarea data-bind="lokasi:${L.id}:${f.id}">${esc(L[f.id])}</textarea>`; });
    h += `</div>`;
  }
  if (!isKontrol(lok) && videoOn()) {
    h += `<div class="card"><h2>Video traffic</h2>
            ${pj.link_video_luar ? `<a class="btnlink" href="${esc(pj.link_video_luar)}" target="_blank" rel="noopener">${ic("folder_open", "sm")}Folder upload dosen</a>` : ""}
      <div class="grid">
        <div><label>Video mulai</label>${L.vidMulai ? timeChip(L.vidMulai, "lokasi:" + L.id + ":vidMulai", L.vidMulaiEdit) : `<button class="sm" data-act="stamp" data-target="lokasi:${L.id}:vidMulai">Catat mulai</button>`}</div>
        <div><label>Video selesai</label>${L.vidSelesai ? timeChip(L.vidSelesai, "lokasi:" + L.id + ":vidSelesai", L.vidSelesaiEdit) : `<button class="sm" data-act="stamp" data-target="lokasi:${L.id}:vidSelesai">Catat selesai</button>`}</div>
        <div><label>Status video</label><select data-bind="lokasi:${L.id}:video">${opts(OPS.video, L.video, false)}</select></div>
        <div><label>Link</label><input data-bind="lokasi:${L.id}:link" value="${esc(L.link)}"></div>
      </div>${pj.izin_video ? videoUploadBox(e.code, lok) : ""}</div>`;
  } else if (isKontrol(lok)) {
    h += `<div class="card"><h2>Kendaraan di kontrol</h2><label class="chk"><input type="checkbox" data-bind="lokasi:${L.id}:adaKendaraan" ${L.adaKendaraan ? "checked" : ""}>Ada kendaraan lewat</label></div>`;
  }
  if (K.insiden) {
    const ins = S.insiden.filter((i) => i.ev === e.code && i.lok === lok);
    h += `<div class="card"><h2>Insiden</h2>
      ${ins.length ? `<table><tr><th>Jam</th><th>Kode</th><th>Kejadian</th><th>Tindakan</th><th></th></tr>${ins.map((i) => `<tr><td>${fmtHM(i.jam)}</td><td class="code">${esc(String(i.kode).replace(e.code + "-" + lok + "-", ""))}</td><td>${esc(i.jenis)}</td><td>${esc(i.tindakan)}</td><td><button class="sm" data-act="del-ins" data-id="${i.id}">✕</button></td></tr>`).join("")}</table>` : ``}
      <hr><div class="grid">
        <div><label>Untuk</label><select id="insKode">${[...list.map((c) => [sampleCode(e.code, lok, c), "Sampel " + c]), ...(K.fieldBlank ? [[fb.id, "Field blank"]] : []), ...(holdAH ? [[ah.id, "Air hujan"]] : []), ["(umum)", "Umum"]].map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join("")}</select></div>
        <div><label>Kejadian</label><select id="insJenis">${opts(T.insiden, "", false)}</select></div>
      </div>
      <label style="margin-top:8px">Tindakan</label><input id="insTindakan">
      <button class="pri" style="margin-top:8px;width:100%" data-act="add-ins">Catat insiden</button>
    </div>`;
  }
  if (K.foto) {
    const fts = S.foto.filter((f) => f.ev === e.code && f.lok === lok);
    h += `<div class="card"><h2>Foto</h2>
      <div class="btnrow"><select id="fotoJenis" aria-label="Jenis foto" style="flex:2">${opts(T.foto, "", false)}</select></div>
      <div class="btnrow" style="margin-top:8px"><button class="pri" data-act="foto" data-src="cam">${ic("photo_camera", "sm")}Kamera</button><button data-act="foto" data-src="gal">${ic("image", "sm")}Galeri</button></div>
      <div class="thumbs">${fts.map((f) => `<figure><img data-foto="${f.id}" alt="${esc(f.jenis)}"><figcaption>${esc(f.jenis)} · ${fmtHM(f.jam)} · <span class="pill ${f.status === "COMPLETE" ? "ok" : f.status === "NEEDS_ATTENTION" ? "bad" : "warn"}">${f.remote ? "dari HP lain" : FOTO_STATUS[f.status] || "menunggu"}</span> ${f.status === "NEEDS_ATTENTION" ? `<a href="#" data-act="retry-foto" data-id="${f.id}">coba lagi</a>` : ""} <a href="#" data-act="del-foto" data-id="${f.id}">hapus</a></figcaption></figure>`).join("")}</div>
      
    </div>`;
  }
  const banner = h.startsWith('<div class="banner">') ? h.slice(0, h.indexOf("</div>") + 6) : "";
  const body = banner ? h.slice(banner.length) : h, [lft, rgt] = body.split("<!--SPLIT-->");
  return `${banner}<div class="lap-grid"${banner ? ' style="margin-top:16px"' : ""}><div class="col-l">${lft}</div><div class="col-r">${rgt || ""}</div></div>`;
}

/* ================= Tab: Event ================= */
function renderEvent() {
  const e = curEv(), codes = Object.keys(S.events).sort();
  let h = `<div class="card"><h2>Daftar event</h2>`;
  h += codes.length ? `<table><tr><th>Kode</th><th>Jenis</th><th>Tanggal</th><th>Status</th></tr>${codes.map((c) => { const x = S.events[c]; return `<tr data-act="pick-event" data-ev="${c}" style="cursor:pointer"><td><b>${c}</b></td><td>${esc(x.jenis)}</td><td>${esc(x.tanggal)}</td><td>${esc(x.status)}</td></tr>`; }).join("")}</table>` : `<p class="muted">Belum ada event.</p>`;
  h += projEventsCanEdit() ? `<button class="pri" style="margin-top:10px;width:100%" data-act="new-event">Event baru · ${nextEventCode()}</button>
    </div>` : `<p class="muted" style="margin:8px 0 0">Event dibuat oleh host.</p></div>`;
  if (!e) return h;
  h += `<div class="card"><h2>Detail ${e.code}</h2>
    <div class="grid">
      <div><label>Jenis event</label><select data-bind="ev:${e.code}:jenis" ${projEventsCanEdit() ? "" : "disabled"}>${opts(["Reguler", ...lokList().filter((l) => !isKontrol(l)).map((l) => "FT-" + l)].concat(e.jenis && e.jenis !== "Reguler" && !lokList().includes(e.jenis.slice(3)) ? [e.jenis] : []), e.jenis, false)}</select></div>
      <div><label>Tanggal</label><input type="date" data-bind="ev:${e.code}:tanggal" value="${esc(e.tanggal)}"></div>
      <div><label>Hujan mulai</label>${e.hujanMulai ? timeChip(e.hujanMulai, "ev:" + e.code + ":hujanMulai", e.hujanMulaiEdit) : `<button class="sm ok" data-act="stamp" data-target="ev:${e.code}:hujanMulai">Hujan mulai</button>`}</div>
      <div><label>Hujan berhenti</label>${e.hujanBerhenti ? timeChip(e.hujanBerhenti, "ev:" + e.code + ":hujanBerhenti", e.hujanBerhentiEdit) : `<button class="sm" data-act="stamp" data-target="ev:${e.code}:hujanBerhenti">Hujan berhenti</button>`}</div>
      <div><label>Kondisi hujan</label><select data-bind="ev:${e.code}:hujan">${opts(OPS.hujan, e.hujan)}</select></div>
      <div><label>ADD (hari kering)</label><input inputmode="decimal" data-bind="ev:${e.code}:add" value="${esc(e.add)}"></div>
      <div><label>Status event</label><select data-bind="ev:${e.code}:status">${opts(OPS.statusEvent, e.status, false)}</select></div>
    </div>
    ${S.ah[e.code + "-AH"] && rain(S.ah[e.code + "-AH"]).mm != null ? `<p style="margin-top:8px">${rainText(S.ah[e.code + "-AH"])}</p>` : ""}
    <label style="margin-top:8px">Catatan event</label><textarea data-bind="ev:${e.code}:catatan">${esc(e.catatan)}</textarea>
  </div>`;
  h += `<div class="card"><h2>Status lokasi</h2><table><tr><th>Lokasi</th><th>Sampling</th><th class="n">Botol</th><th>FB</th></tr>${lokList().map((l) => {
    const L = S.lokasi[lokKey(e.code, l)], fb = S.fb[`${e.code}-FB-${l}`], list = ivList(e.code, l);
    const done = L ? list.filter((c) => L.intervals[c] && L.intervals[c].aktual).length : 0;
    return `<tr><td><b>${l}</b></td><td>${L && L.runoffMulai ? fmtHM(L.runoffMulai) : "–"}</td><td class="n">${done}/${list.length}</td><td>${fb && fb.jam ? "✔" : "–"}</td></tr>`;
  }).join("")}</table></div>`;
  return h;
}

/* ================= Tab: Traffic ================= */
let swSpeed = null;
function trElapsed(T) { const c = T.clock || {}; return (c.acc || 0) + (c.start ? Date.now() - c.start : 0); }
function trSegAt(ms) { const i = Math.floor(ms / 300000); return `${i * 5}-${i * 5 + 5}`; }
function trEnsureSeg(T, seg) { const last = (s) => parseInt(s.split("-")[1], 10), want = last(seg); while (last(T.segs[T.segs.length - 1]) < want) { const l = last(T.segs[T.segs.length - 1]); T.segs.push(`${l}-${l + 5}`); } }
function trStep() { return +S.settings.trStep || 1; }
function kendProj() { return kendList().map((x) => x.k); }
function trShown() { const h = S.settings.trHide || {}; return kendProj().filter((k) => !h[k]); }
let trMenu = null;
function trChart(T) {
  const C0 = trCounts(T), shown = trShown(), K = trCodes(T).filter((k) => kendProj().includes(k) || T.segs.some((s) => C0[s][k] > 0)), C = C0, tot = (s) => K.reduce((a, k) => a + Math.max(0, C[s][k]), 0);
  const segs = T.segs.filter((s, i) => i < 4 || T.segs.slice(i).some((x) => tot(x) > 0));
  const max = Math.max(1, ...segs.map(tot)), totAll = {}; K.forEach((k) => (totAll[k] = segs.reduce((a, s) => a + Math.max(0, C[s][k]), 0)));
  const grand = K.reduce((a, k) => a + totAll[k], 0), tot20 = segs.slice(0, 4).reduce((a, s) => a + tot(s), 0);
  if (!grand) return `<p class="muted">Belum ada hitungan. Grafik muncul setelah kendaraan pertama dihitung.</p>`;
  const cols = segs.map((s) => { const n = tot(s), tip = `${s} mnt: ` + K.map((k) => `${esc(kendName(k))} ${C[s][k]}`).join(", ") + ` (total ${n})`;
    return `<div class="trcol" title="${tip}" aria-label="${tip}" role="img"><span class="v">${n || ""}</span><div class="bar" style="height:calc((100% - 18px) * ${(n / max).toFixed(4)})">${K.slice().reverse().map((k) => C[s][k] > 0 ? `<i class="c${kendC(k)}" style="flex:${C[s][k]}"></i>` : "").join("")}</div><span class="x">${s.replace("-", "–")}</span></div>`; }).join("");
  const view = S.settings.trView === "line" ? "line" : "bar";
  const W = 320, H = 170, pl = 8, pr = 8, pt = 14, pb = 22, n = segs.length, mx = Math.max(1, ...segs.flatMap((s) => K.map((k) => C[s][k]))), xs = (i) => pl + (n === 1 ? (W - pl - pr) / 2 : (i * (W - pl - pr)) / (n - 1)), ys = (v) => pt + (H - pt - pb) * (1 - Math.max(0, v) / mx);
  const line = `<svg class="trline" viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik garis jumlah kendaraan per 5 menit"><line x1="${pl}" x2="${W - pr}" y1="${H - pb}" y2="${H - pb}" class="base"></line><text x="${pl}" y="10" class="ax">${mx}</text>
    ${K.map((k) => `<polyline class="ln l${kendC(k)}" points="${segs.map((s, i) => `${xs(i).toFixed(1)},${ys(C[s][k]).toFixed(1)}`).join(" ")}"></polyline>${segs.map((s, i) => `<circle class="pt f${kendC(k)}" cx="${xs(i).toFixed(1)}" cy="${ys(C[s][k]).toFixed(1)}" r="4"><title>${esc(kendName(k))} ${s} mnt: ${C[s][k]}</title></circle>`).join("")}`).join("")}
    ${segs.map((s, i) => `<text x="${xs(i).toFixed(1)}" y="${H - 6}" class="ax" text-anchor="${n > 1 && i === 0 ? "start" : n > 1 && i === n - 1 ? "end" : "middle"}">${s.replace("-", "–")}</text>`).join("")}</svg>`;
  return `<div class="trhead"><div class="trlegend">${K.map((k) => `<span><i class="c${kendC(k)}"></i>${esc(kendName(k))}</span>`).join("")}</div>
    <div class="chips seg" role="group" aria-label="Tampilan rekap"><button data-act="tr-view" data-v="bar" class="${view === "bar" ? "on" : ""}" aria-pressed="${view === "bar"}">Batang</button><button data-act="tr-view" data-v="line" class="${view === "line" ? "on" : ""}" aria-pressed="${view === "line"}">Garis</button></div></div>
    ${view === "bar" ? `<div class="trchart" style="--n:${segs.length}">${cols}</div>` : line}
    <table><tr><th>Jenis</th><th class="n">Jumlah</th><th class="n">%</th></tr>${K.map((k) => `<tr><td><i class="sw c${kendC(k)}"></i>${esc(kendName(k))}</td><td class="n">${totAll[k]}</td><td class="n">${fmtN((100 * totAll[k]) / grand, 1)}</td></tr>`).join("")}
    <tr><td><b>Total</b></td><td class="n"><b>${grand}</b></td><td></td></tr>
    <tr><td>Kendaraan/jam (0–20 mnt)</td><td class="n">${tot20 * 3}</td><td></td></tr></table>
    <details><summary>Tabel per segmen</summary><div class="tscroll"><table><tr><th>Menit</th>${K.map((k) => `<th class="n">${esc(kendName(k))}</th>`).join("")}<th class="n">Total</th></tr>${segs.map((s) => `<tr><td>${s}</td>${K.map((k) => `<td class="n">${C[s][k]}</td>`).join("")}<td class="n"><b>${tot(s)}</b></td></tr>`).join("")}</table></div></details>`;
}
function trUpdate(T) {
  const C = trCounts(T); trCodes(T).forEach((k) => { const b = document.querySelector(`[data-act="tally"][data-k="${k}"] span`); if (b) b.textContent = T.segs.reduce((a, s) => a + C[s][k], 0); });
  const ch = $("#trChart"); if (ch) ch.innerHTML = trChart(T);
}
function renderTraffic() {
  const e = curEv();
  if (!e) return `<div class="card empty">Buat event dulu di tab Event.</div>`;
  const T = ensureTraffic(e.code, curLok()), C = trCounts(T), run = !!(T.clock && T.clock.start), el = trElapsed(T), step = trStep();
  const totK = (k) => T.segs.reduce((a, s) => a + C[s][k], 0);
  return `<div class="card"><h2>Hitung dari video ${e.code}</h2>
    <div class="trclock"><div class="tl"><span class="lbl">Waktu video</span><b id="trClock">${fmtDur(el / 1000)}</b><span class="lbl" id="trSegLbl">Masuk segmen ${trSegAt(el).replace("-", "–")} mnt</span></div>
      <div class="trbtns"><button class="icbtn ${run ? "" : "pri"}" data-act="tr-clock" aria-label="${run ? "Jeda" : el ? "Lanjut" : "Mulai"} waktu video">${ic(run ? "pause" : "play_arrow")}</button><button class="icbtn" data-act="tr-reset" aria-label="Stop, kembali ke 00:00" ${el ? "" : "disabled"}>${ic("stop")}</button></div></div>
    <div class="trstep"><span class="muted">Per ketuk</span><div class="chips">${[1, 2, 5].map((n) => `<button data-act="tr-step" data-n="${n}" class="${n === step ? "on" : ""}">+${n}</button>`).join("")}</div></div>
    <div class="tally n${trShown().length}">${trShown().map((k) => `<div class="tcell"><button class="tk${kendC(k)}" data-act="tally" data-k="${k}">${esc(kendName(k))}<span>${totK(k)}</span></button><button class="tmenu" data-act="tr-menu" data-k="${k}" aria-label="Pilihan ${esc(kendName(k))}" aria-expanded="${trMenu === k}" aria-haspopup="true">${ic("more_vert", "sm")}</button>${trMenu === k ? `<div class="tpop" role="menu"><button role="menuitem" data-act="tally-minus" data-k="${k}">Kurangi ${step}</button><button role="menuitem" data-act="tr-hide" data-k="${k}">Sembunyikan ${esc(kendName(k))}</button></div>` : ""}</div>`).join("")}</div>
    ${trShown().length < kendProj().length ? `<p class="trhidden"><span class="muted">Tidak dihitung di HP ini: ${kendProj().filter((k) => !trShown().includes(k)).map((k) => kendName(k)).join(", ")}</span> <button class="sm" data-act="tr-showall">Tampilkan semua</button></p>` : ""}
  </div>
  <div class="card"><h2>Rekap ${curLok()}</h2><div id="trChart" class="trwrap">${trChart(T)}</div></div>
`;
}

/* ================= Tab: Data ================= */
function statusText(kind) {
  const e = curEv(); if (!e) return "";
  const L = (l) => S.lokasi[lokKey(e.code, l)];
  if (kind === "merah") return `*Status MERAH — event berjalan*\nEvent: ${e.code} (${e.jenis})\nJam hujan mulai: ${fmtHM(e.hujanMulai) || "____"}\n${lokList().map((l) => `Sampling ${l} mulai: ${L(l) && L(l).runoffMulai ? fmtHM(L(l).runoffMulai) : "____"}`).join("\n")}\nFB: ${lokList().map((l) => (S.fb[`${e.code}-FB-${l}`] || {}).jam ? l + " ✔" : l + " –").join(", ")}\nAir hujan: ${(S.ah[e.code + "-AH"] || {}).buka ? "dibuka " + fmtHM(S.ah[e.code + "-AH"].buka) : "belum"}`;
  return `*Status SELESAI — ${e.code}*\n${lokList().map((l) => { const x = L(l), list = ivList(e.code, l), d = x ? list.filter((c) => x.intervals[c] && x.intervals[c].aktual).length : 0; return `${l}: ${d}/${list.length} botol${x && x.runoffBerhenti ? ", sampling berhenti " + fmtHM(x.runoffBerhenti) : ""}`; }).join("\n")}\nInsiden: ${S.insiden.filter((i) => i.ev === e.code).length}\nVideo: ${lokList().filter((l) => !isKontrol(l)).map((l) => l + " " + ((L(l) || {}).video === "Sudah di folder dosen" ? "di folder dosen" : "belum dipindah")).join(", ")}`;
}
function renderSyncCard() {
  const st = Sync.status;
  return `<div class="card" id="syncCard"><h2>Sinkronisasi</h2>
    ${Sync.enabled() ? `<table>
      <tr><td>Data menunggu</td><td class="n"><b>${st.pendingData}</b></td></tr>
      <tr><td>Foto menunggu</td><td class="n"><b>${st.pendingFoto}</b>${st.failedFoto ? ` (${st.failedFoto} perlu dicek)` : ""}</td></tr>
      <tr><td>Terakhir berhasil</td><td class="n">${ago(st.lastOk)}</td></tr>
      ${st.lastError ? `<tr><td>Error terakhir</td><td class="n" style="color:var(--err)">${esc(st.lastError)}</td></tr>` : ""}
    </table><button class="pri" style="margin-top:8px;width:100%" data-act="sync-now" ${st.running ? "disabled" : ""}>${st.running ? "Mengirim…" : "Kirim"}</button>`
    : `<p class="muted">Mode lokal.</p>`}
  </div>`;
}
function renderDataCards() {
  const T = tables();
  return `<div class="card"><h2>Ekspor CSV</h2>
    <table><tr><th>Tabel</th><th class="n">Baris</th><th></th></tr>${Object.keys(T).map((k) => `<tr><td>${k}</td><td class="n">${T[k].length - 1}</td><td><button class="sm" data-act="csv" data-t="${k}">Unduh</button></td></tr>`).join("")}</table></div>
  <div class="card"><h2>Cadangan</h2>
    
    <div class="btnrow"><button class="pri" data-act="export-json">Ekspor JSON</button><button data-act="share-json">Bagikan</button><button data-act="import-json">Impor JSON</button></div>
    <div class="btnrow" style="margin-top:8px"><button data-act="dl-foto">Unduh foto (${S.foto.filter((f) => !f.remote).length})</button></div>
  </div>
  <div class="card"><h2>Pesan grup</h2>
    <div class="btnrow"><button data-act="copy-status" data-k="merah">Status MERAH</button><button data-act="copy-status" data-k="selesai">Status SELESAI</button></div>
  </div>
  <div class="card"><h2>Hapus data</h2>
    <p class="muted" style="margin:0 0 8px">${S.settings.project && S.settings.project.role === "host" ? "Kamu host: event yang dihapus hilang dari HP seluruh tim dan Pantau. Datanya dipindah ke sheet \"EVENT DIHAPUS\" di spreadsheet." : "Hanya menghapus dari HP ini. Data di server tetap ada."}</p>
    <div class="btnrow"><button class="bad" data-act="del-event">Hapus event ${esc(S.settings.cur.ev)}</button><button class="bad" data-act="wipe">Hapus semua data</button></div></div>`;
}

/* ================= Tab: Jadwal ================= */
const jd = { start: null, sel: null, mode: "", loading: false, err: "", last: 0, unsupported: false };
const HARI = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const fmtTgl = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long" });
const fmtTglPendek = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short" });
function ymd(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function weekStart(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
function jdDays() { const s = jd.start || weekStart(new Date()); return [...Array(7)].map((_, i) => new Date(s.getFullYear(), s.getMonth(), s.getDate() + i)); }
function jdKey(n, d) { return n + "|" + d; }
function jdGet(n, d) { const x = (S.jadwal || {})[jdKey(n, d)]; return x && x.status ? x : null; }
function jdCanEdit(n) { return canEditLists() || n === S.settings.saya; }
function jdHM(t) { const [h, m] = String(t || "").split(":"); return String(+h) + (m && m !== "00" ? "." + m : ""); }
function jdDesc(x) { return !x ? "belum diisi" : x.status === "full" ? "bisa seharian" : `bisa ${x.mulai}–${x.selesai}`; }
function jdSet(n, d, status, mulai, selesai) {
  S.jadwal = S.jadwal || {};
  S.jadwal[jdKey(n, d)] = { nama: n, tanggal: d, status, mulai: status === "jam" ? mulai : "", selesai: status === "jam" ? selesai : "", updated: nowIso(), pending: true };
  Store.save(S); jdSync(true);
}
async function jdSync(force) {
  if (!Sync.enabled() || jd.loading || jd.unsupported || !navigator.onLine) return;
  const pend = Object.values(S.jadwal || {}).filter((x) => x.pending);
  if (!force && !pend.length && Date.now() - jd.last < 30000) return;
  jd.loading = true;
  try {
    const j = await Sync.call({ action: "jadwal", set: pend.map(({ nama, tanggal, status, mulai, selesai, updated }) => ({ nama, tanggal, status, mulai, selesai, updated })) });
    (j.entries || []).forEach((r) => { const k = jdKey(r.nama, r.tanggal), loc = S.jadwal[k]; if (loc && loc.pending && loc.updated > r.updated) return; S.jadwal[k] = Object.assign({}, r, { pending: false }); });
    (j.rejected || []).forEach((k) => { if (S.jadwal[k]) S.jadwal[k].pending = false; });
    jd.err = (j.rejected || []).length ? "Sebagian jadwal ditolak server (nama tidak ada di daftar tim)" : "";
    jd.last = Date.now();
  } catch (x) {
    if (x.code === "UNKNOWN_ACTION") { jd.unsupported = true; jd.err = "Server belum mendukung jadwal. Jadwal hanya tersimpan di HP ini."; } else jd.err = "Jadwal belum tersinkron: " + x.message;
  }
  jd.loading = false; Store.save(S);
  if (tab === "jadwal" && !document.activeElement.matches("input,textarea,select")) render();
}
function jdMonthStart() { const b = jd.month || new Date(); return new Date(b.getFullYear(), b.getMonth(), 1); }
function jdMonth(names, me, today) {
  const m0 = jdMonthStart(), m1 = new Date(m0.getFullYear(), m0.getMonth() + 1, 0), cells = [];
  for (let d = weekStart(m0); d <= m1 || d.getDay() !== 1; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) cells.push(d);
  const fmtBulan = new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" });
  let h = `<div class="jdnav"><button class="icbtn" data-act="jd-month" data-d="-1" aria-label="Bulan sebelumnya">${ic("chevron_left")}</button>
    <b>${fmtBulan.format(m0)}</b>
    <button class="icbtn" data-act="jd-month" data-d="1" aria-label="Bulan berikutnya">${ic("chevron_right")}</button></div>
    <div class="jdcal">${["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((x) => `<div class="jdwd" aria-hidden="true">${x}</div>`).join("")}
    ${cells.map((d) => {
      const ds = ymd(d), out = d.getMonth() !== m0.getMonth(), xs = names.map((n) => jdGet(n, ds)), c = xs.filter(Boolean).length, mine = me ? jdGet(me, ds) : null;
      const lab = `${fmtTgl.format(d)}: ${c} dari ${names.length} orang bisa${me ? ", kamu " + jdDesc(mine) : ""}`;
      return `<button class="jdday${out ? " out" : ""}${ds === today ? " today" : ""}${jd.day === ds ? " sel" : ""}${mine ? " mine-" + (mine.status === "full" ? "g" : "y") : ""}" data-act="jd-day" data-d="${ds}" aria-label="${esc(lab)}" aria-pressed="${jd.day === ds}">
        <span class="dn">${d.getDate()}</span><span class="bars">${xs.map((x) => `<i class="${x ? (x.status === "full" ? "g" : "y") : ""}"></i>`).join("")}</span><span class="cnt">${c ? c + "/" + names.length : ""}</span></button>`;
    }).join("")}</div>`;
  if (jd.day) {
    const dt = new Date(jd.day + "T00:00:00");
    h += `<div class="jdlist"><p><b>${fmtTgl.format(dt)}</b></p>${names.map((n) => {
      const x = jdGet(n, jd.day), cls = x ? (x.status === "full" ? "g" : "y") : "", sel = jd.sel && jd.sel.n === n && jd.sel.d === jd.day ? " sel" : "";
      const txt = !x ? "Belum diisi" : x.status === "full" ? "Seharian" : `${x.mulai}–${x.selesai}`;
      const inner = `<span class="nm">${esc(n)}</span><span class="jc mini ${cls}">${x && x.status === "full" ? ic("check_circle", "sm") : ""}</span><span class="st">${txt}</span>`;
      return jdCanEdit(n) ? `<button class="jdrow${n === me ? " me" : ""}${sel}" data-act="jd-cell" data-n="${esc(n)}" data-d="${jd.day}" aria-label="${esc(n + ", " + jdDesc(x))}">${inner}</button>` : `<div class="jdrow ro${n === me ? " me" : ""}">${inner}</div>`;
    }).join("")}</div>`;
  }
  return h;
}
function renderJadwal() {
  setTimeout(() => jdSync(false), 0);
  const names = teamNames(), days = jdDays(), today = ymd(new Date()), me = S.settings.saya || "";
  let h = `<div class="card"><h2>Jadwal ketersediaan</h2>`;
  if (!names.length) return h + `<p class="muted">Belum ada nama anggota. ${canEditLists() ? "Tambahkan di Setelan → Tim." : "Host belum menambahkan nama tim."}</p></div>`;
  const s = days[0], e = days[6], month = S.settings.jdView === "month";
  h += `<div class="jdtop"><div class="jdme"><label for="jdSaya">Saya</label><select id="jdSaya">${opts(names, me)}</select>
    <div class="chips seg" role="group" aria-label="Tampilan jadwal"><button data-act="jd-view" data-v="week" class="${month ? "" : "on"}" aria-pressed="${!month}">Minggu</button><button data-act="jd-view" data-v="month" class="${month ? "on" : ""}" aria-pressed="${month}">Bulan</button></div></div></div>`;
  if (month) h += jdMonth(names, me, today);
  else h += `<div class="jdnav"><button class="icbtn" data-act="jd-week" data-d="-7" aria-label="Minggu sebelumnya">${ic("chevron_left")}</button>
    <b>${fmtTglPendek.format(s)} – ${fmtTglPendek.format(e)} ${e.getFullYear()}</b>
    <button class="icbtn" data-act="jd-week" data-d="7" aria-label="Minggu berikutnya">${ic("chevron_right")}</button></div>
    <div class="tscroll"><table class="jd"><thead><tr><th class="jdn">Nama</th>${days.map((d) => `<th class="${ymd(d) === today ? "today" : ""}">${HARI[d.getDay()]}<br><b>${d.getDate()}</b></th>`).join("")}</tr></thead><tbody>
    ${names.map((n) => `<tr class="${n === me ? "me" : ""}"><th class="jdn" scope="row">${esc(n)}</th>${days.map((d) => {
      const ds = ymd(d), x = jdGet(n, ds), cls = x ? (x.status === "full" ? "g" : "y") : "", sel = jd.sel && jd.sel.n === n && jd.sel.d === ds ? " sel" : "";
      const inner = x ? (x.status === "full" ? ic("check_circle", "sm") : `<span>${jdHM(x.mulai)}</span><span>${jdHM(x.selesai)}</span>`) : "";
      const lab = `${n}, ${fmtTgl.format(d)}: ${jdDesc(x)}`;
      return `<td>${jdCanEdit(n) ? `<button class="jc ${cls}${sel}" data-act="jd-cell" data-n="${esc(n)}" data-d="${ds}" aria-label="${esc(lab)}">${inner}</button>` : `<span class="jc ${cls} ro" title="${esc(lab)}">${inner}</span>`}</td>`;
    }).join("")}</tr>`).join("")}
    <tr class="jdsum"><th class="jdn" scope="row">Bisa</th>${days.map((d) => { const c = names.filter((n) => jdGet(n, ymd(d))).length; return `<td class="n">${c}/${names.length}</td>`; }).join("")}</tr>
    </tbody></table></div>`;
  h += `<div class="jdleg"><span><i class="jc g mini">${ic("check_circle", "sm")}</i>Bisa seharian</span><span><i class="jc y mini">8–12</i>Bisa jam tertentu</span><span><i class="jc mini"></i>Belum diisi</span></div>`;
  if (jd.sel) {
    const { n, d } = jd.sel, x = jdGet(n, d), dt = new Date(d + "T00:00:00");
    h += `<div class="jdedit"><p><b>${esc(n)}</b> · ${fmtTgl.format(dt)}</p>
      <div class="btnrow"><button class="jopt g ${x && x.status === "full" ? "on" : ""}" data-act="jd-set" data-s="full">${ic("check_circle", "sm")}Bisa seharian</button>
      <button class="jopt y ${jd.mode === "jam" ? "on" : ""}" data-act="jd-set" data-s="jam">${ic("timer", "sm")}Jam tertentu</button></div>
      ${jd.mode === "jam" ? `<div class="grid" style="margin-top:8px"><div><label for="jdMulai">Dari</label><input type="time" id="jdMulai" value="${esc(x && x.mulai || "08:00")}"></div><div><label for="jdSelesai">Sampai</label><input type="time" id="jdSelesai" value="${esc(x && x.selesai || "12:00")}"></div></div>
        <button class="pri" style="margin-top:8px;width:100%" data-act="jd-save-jam">Simpan jam</button>` : ""}
      <div class="btnrow" style="margin-top:8px">${x ? `<button data-act="jd-set" data-s="">Kosongkan</button>` : ""}<button data-act="jd-close">Tutup</button></div></div>`;
  }
  const pend = Object.values(S.jadwal || {}).filter((x) => x.pending).length;
  h += `<p class="muted jdst">${!S.settings.project ? "" : jd.err ? `<span style="color:var(--err)">${esc(jd.err)}</span>` : jd.loading ? "Menyinkronkan…" : pend ? pend + " perubahan menunggu dikirim" : jd.last ? "Tersinkron " + ago(new Date(jd.last).toISOString()) : ""}</p></div>`;
  return h;
}

/* ================= Tab: Setelan ================= */
function renderSetelan() {
  const s = S.settings;
  return `${renderProjectCard()}
  ${renderSyncCard()}
  ${renderTimCard()}
  ${renderLokasiCard()}
  ${renderTemplateCard()}
  <div class="card"><h2>Peringatan</h2>
    <label class="chk"><input type="checkbox" data-bind="set:bunyi" ${s.bunyi ? "checked" : ""}>Bunyi</label>
    <label class="chk"><input type="checkbox" data-bind="set:getar" ${s.getar ? "checked" : ""} ${canVibrate ? "" : "disabled"}>Getar</label>
    <label class="chk"><input type="checkbox" data-bind="set:wake" ${s.wake ? "checked" : ""}>Layar tetap menyala</label>
    <button class="sm" data-act="test-alarm" style="margin-top:6px">Tes</button>${noVibrateNote()}</div>
  <div class="card"><h2>Tombol hitung</h2>
    <label>Getar</label><select data-bind="set:getarTally">${[["0", "Mati"], ["30", "Lemah"], ["60", "Sedang"], ["100", "Kuat"]].map(([v, t]) => `<option value="${v}" ${String(s.getarTally) === v ? "selected" : ""}>${t}</option>`).join("")}</select>
    <label class="chk" style="margin-top:8px"><input type="checkbox" data-bind="set:bunyiTally" ${s.bunyiTally ? "checked" : ""}>Bunyi klik</label>
    <button class="sm" data-act="test-tally" style="margin-top:6px">Tes</button>${noVibrateNote()}</div>
  ${renderDataCards()}
  <details class="card"><summary><b>Lanjutan</b></summary>
    <label style="margin-top:8px">Alamat server</label><input data-bind="set:endpoint" value="${esc(s.endpoint)}" placeholder="${esc(CONFIG.SERVER_URL || "https://script.google.com/macros/s/…/exec")}">
    <label style="margin-top:8px">ID perangkat</label><input data-bind="set:device" value="${esc(s.device)}">
  </details>
  <div class="card muted" id="storeInfo">Versi ${APP_VERSION}. Data tersimpan di HP ini (IndexedDB)${Store.status.migrated ? "; data v0.1 sudah dipindahkan" : ""}${Store.status.persisted === false ? ". Browser belum mengizinkan penyimpanan permanen; ekspor JSON secara berkala." : "."}</div>
  ${renderDelProjectCard()}`;
}

/* ================= Proyek: onboarding, kartu proyek, panel host ================= */
let obMode = "join", obPrefill = "";
function renderOnboard() {
  const srv = Sync.endpoint();
  const tabs = `<div class="chips"><button data-act="ob-mode" data-m="join" class="${obMode === "join" ? "on" : ""}">Gabung proyek</button><button data-act="ob-mode" data-m="create" class="${obMode === "create" ? "on" : ""}">Buat proyek</button></div>`;
  let h = `<div class="card"><h2>Masuk</h2>${tabs}`;
  if (!srv) h += `<label>Alamat server</label><input id="obServer" placeholder="https://script.google.com/macros/s/…/exec">`;
  if (obMode === "join") {
    h += obPrefill ? `<p class="invite">Undangan ke proyek <b class="code">${esc(obPrefill)}</b> <button class="sm" data-act="ob-change-id">Ganti</button></p><input id="obId" type="hidden" value="${esc(obPrefill)}">
      <label style="margin-top:8px" for="obPin">PIN dari host</label><input id="obPin" type="password" placeholder="PIN" autofocus>`
    : `<label style="margin-top:8px">ID proyek</label><input id="obId" autocapitalize="characters" value="" placeholder="ID proyek">
      <label style="margin-top:8px">PIN</label><input id="obPin" type="password" placeholder="PIN">`;
    h += `
      <button class="pri big" style="margin-top:12px" data-act="ob-join">Masuk</button>`;
  } else {
    h += `<label style="margin-top:8px">Nama proyek</label><input id="obNama" >
      <label style="margin-top:8px">ID proyek</label><input id="obId" autocapitalize="characters" placeholder="mis. MP-ITB">
      <div class="grid" style="margin-top:8px"><div><label>PIN tim</label><input id="obPinTim" type="password"></div><div><label>PIN host</label><input id="obPinHost" type="password"></div></div>
      <label style="margin-top:8px">Link folder Google Drive</label><input id="obFolder" placeholder="https://drive.google.com/drive/folders/…">
      <p class="muted">Folder dibagikan sebagai Editor.</p>
      <div id="obHelp"></div>
      <button class="pri big" style="margin-top:8px" data-act="ob-create">Buat proyek</button>`;
  }
  h += `<p class="ob-alt"><a href="#" data-act="ob-local">Mode lokal</a></p></div>`;
  return h;
}
let lokEdit = null;
async function saveLokEdit() {
  if (!lokEdit) return;
  if (S.settings.project) await Sync.updateConfig({ lokasi: lokEdit }); else S.settings.lokasiList = lokEdit;
  lokEdit = null; if (!lokList().includes(curLok())) S.settings.cur.lok = lokList()[0];
  save();
}
function showLog() {
  const st = Sync.status, on = Sync.enabled();
  const probs = S.foto.filter((f) => !f.remote && f.status !== "COMPLETE" && f.status !== "LOCAL_ONLY");
  const dataTxt = !on ? "Tidak tersambung ke server (mode lokal atau belum masuk proyek)." : !navigator.onLine ? `Offline. ${st.pendingData} data menunggu sinyal.` : st.lastError ? "Gangguan: " + st.lastError : st.pendingData ? `${st.pendingData} data menunggu dikirim.` : "Semua data terkirim.";
  const fotoTxt = !on ? "Foto tersimpan di HP." : S.settings.project && !S.settings.project.izin_foto ? "Upload foto dimatikan host; foto disimpan di HP." : st.failedFoto ? `${st.failedFoto} foto perlu dicek.` : st.pendingFoto ? `${st.pendingFoto} foto menunggu dikirim.` : "Semua foto terkirim.";
  let box = $("#logModal");
  if (!box) { box = document.createElement("dialog"); box.id = "logModal"; box.setAttribute("aria-labelledby", "logTitle"); document.body.appendChild(box); box.addEventListener("close", () => { if (logReturn) logReturn.focus(); }); }
  const wasOpen = box.open;
  box.innerHTML = `<div class="sheet"><h2 id="logTitle">Status</h2>
    <p><b>Data</b> · ${esc(dataTxt)}</p><p><b>Foto</b> · ${esc(fotoTxt)}</p>
    ${!Store.status.ok ? `<p style="color:var(--err)"><b>Penyimpanan HP</b> · ${esc(Store.status.lastError)}</p>` : ""}
    <p class="muted">Terakhir berhasil: ${ago(st.lastOk)}</p>
    ${probs.length ? `<h3>Foto tertunda</h3><table>${probs.map((f) => `<tr><td>${esc(f.jenis)} · ${fmtHM(f.jam)}<div class="muted" style="font-size:12px">${esc(FOTO_STATUS[f.status] || f.status)}${f.lastError ? " — " + esc(f.lastError) : ""}</div></td><td>${f.status === "NEEDS_ATTENTION" ? `<button class="sm" data-act="retry-foto" data-id="${f.id}">Coba lagi</button>` : ""}</td></tr>`).join("")}</table>` : ""}
    <h3>Log</h3><div class="logl">${st.log.length ? st.log.map((x) => `<div class="${x.level}"><span>${fmtT(x.t)}</span> ${esc(x.msg)}</div>`).join("") : `<p class="muted">Kosong</p>`}</div>
    <div class="btnrow" style="margin-top:10px">${on ? `<button class="pri" data-act="sync-now">Kirim sekarang</button>` : ""}<button data-act="close-log">Tutup</button></div></div>`;
  if (!wasOpen) { logReturn = document.activeElement; box.showModal(); }
}
let logReturn = null;
function renderTimCard() {
  const edit = canEditLists(), all = teamNames();
  return `<div class="card"><h2>Tim</h2>
    ${all.length ? `<div class="chips">${all.map((n) => edit ? `<button data-act="del-name" data-n="${esc(n)}" title="Hapus">${esc(n)} ✕</button>` : `<span class="pill">${esc(n)}</span>`).join("")}</div>` : ``}
    ${edit ? `<div class="btnrow"><input id="newName" placeholder="Nama" aria-label="Nama anggota" style="flex:3"><button class="pri" data-act="add-name">Tambah</button></div>` : `<p class="muted">Diatur host.</p>`}</div>`;
}
function renderLokasiCard() {
  const edit = canEditLists(), list = lokEdit || lokDefs();
  return `<div class="card"><h2>Lokasi</h2>
    <table class="lokt"><tr><th>Kode</th><th>Titik</th><th>Kontrol</th>${edit ? "<th></th>" : ""}</tr>
    ${list.map((x, i) => `<tr><td class="code">${esc(x.kode)}</td><td>${edit ? `<input data-lok-i="${i}" data-lok-f="titik" value="${esc(x.titik)}" aria-label="Titik ${esc(x.kode)}">` : esc(x.titik)}</td><td>${edit ? `<input type="checkbox" data-lok-i="${i}" data-lok-f="kontrol" ${x.kontrol ? "checked" : ""} aria-label="${esc(x.kode)} lokasi kontrol">` : x.kontrol ? "ya" : ""}</td>${edit ? `<td><button class="sm" data-act="lok-del" data-i="${i}">✕</button></td>` : ""}</tr>`).join("")}</table>
    <div class="ahlok"><span>Penampung air hujan</span>${edit ? `<div class="chips" role="group" aria-label="Lokasi penampung air hujan">${(lokEdit || lokDefs()).map((x) => x.kode).map((l) => `<button data-act="ah-lok" data-lok="${esc(l)}" class="${l === collectorLok() ? "on" : ""}" aria-pressed="${l === collectorLok()}">${esc(l)}</button>`).join("")}</div>` : `<b>${esc(collectorLok())}</b>`}</div>
    ${edit ? `<div class="grid3" style="margin-top:8px"><input id="newLokKode" placeholder="Kode" aria-label="Kode lokasi" autocapitalize="characters"><input id="newLokTitik" placeholder="Titik" aria-label="Nama titik"><label class="chk"><input type="checkbox" id="newLokKontrol">Kontrol</label></div>
      <div class="btnrow" style="margin-top:6px"><button data-act="lok-add">Tambah</button>${lokEdit ? `<button class="pri" data-act="lok-save">Simpan${S.settings.project ? " ke proyek" : ""}</button><button data-act="lok-cancel">Batal</button>` : ""}</div>
      `
    : `<p class="muted">Diatur host.</p>`}</div>`;
}
function renderDelProjectCard() {
  const p = S.settings.project; if (!p || p.role !== "host") return "";
  return `<div class="card"><h2>Hapus proyek</h2>
      <p class="muted" style="margin:0 0 8px">Menghapus proyek <b>${esc(p.id)}</b> untuk seluruh tim: spreadsheet data, folder Foto, dan folder Video dipindah ke Sampah Google Drive (bisa dipulihkan 30 hari). Semua anggota otomatis keluar dari proyek.</p>
      <label for="delPin">Ketik PIN host untuk konfirmasi</label><input id="delPin" type="password" autocomplete="off">
      <button class="bad" style="margin-top:10px;width:100%" data-act="del-project">Hapus proyek ${esc(p.id)}</button></div>`;
}
function renderProjectCard() {
  const p = S.settings.project;
  if (!p) return `<div class="card"><h2>Proyek</h2><button class="pri" data-act="ob-open">Masuk proyek</button></div>`;
  let h = `<div class="card"><h2>Proyek <span class="pill ${p.role === "host" ? "warn" : ""}">${p.role === "host" ? "HOST" : "TIM"}</span></h2>
    <table><tr><td>Nama</td><td><b>${esc(p.nama)}</b></td></tr><tr><td>ID</td><td class="code">${esc(p.id)}</td></tr>
    <tr><td>Upload foto</td><td>${p.izin_foto ? "diizinkan" : "dimatikan host"}</td></tr><tr><td>Upload video</td><td>${p.izin_video ? "diizinkan (maks " + p.video_max_mb + " MB)" : "dimatikan host"}</td></tr></table>
    <div class="btnrow" style="margin-top:8px"><button class="sm" data-act="test-server">Tes koneksi</button><button class="sm" data-act="copy-invite">Salin undangan</button><button class="sm bad" data-act="leave-project">Keluar</button></div>
    </div>`;
  if (p.role === "host") {
    h += `<div class="card"><h2>Panel host</h2>
      ${p.spreadsheetUrl ? `<div class="btnrow"><a class="btnlink" href="${esc(p.spreadsheetUrl)}" target="_blank" rel="noopener">Spreadsheet</a><a class="btnlink" href="${esc(p.folderUrl)}" target="_blank" rel="noopener">Folder</a></div>` : ""}
      <label class="chk" style="margin-top:8px"><input type="checkbox" id="hFoto" ${p.izin_foto ? "checked" : ""}>Upload foto</label>
      <label class="chk"><input type="checkbox" id="hVideo" ${p.izin_video ? "checked" : ""}>Upload video</label>
      <label style="margin-top:6px">Batas ukuran video</label><select id="hMax">${[500, 1024, 2048, 4096].map((v) => `<option value="${v}" ${+p.video_max_mb === v ? "selected" : ""}>${v >= 1024 ? v / 1024 + " GB" : v + " MB"}</option>`).join("")}</select>
      <label style="margin-top:6px">Link folder video dosen</label><input id="hLink" value="${esc(p.link_video_luar)}" placeholder="https://drive.google.com/…">
      <label style="margin-top:6px">PIN tim baru</label><input id="hPin" type="password">
      <button class="pri" style="margin-top:10px;width:100%" data-act="host-save">Simpan</button></div>`;
  }
  return h;
}
function videoUploadBox(ev, lok) {
  const key = lokKey(ev, lok), job = (S.videoUploads || {})[key], p = S.settings.project || {};
  const st = !job ? "" : job.status === "COMPLETE" ? `✔ Terunggah. <a href="${esc(job.link)}" target="_blank" rel="noopener">Buka</a>` : job.status === "PAUSED" ? `Terjeda di ${((job.offset || 0) / 1048576).toFixed(0)} / ${(job.size / 1048576).toFixed(0)} MB. Pilih file yang sama untuk melanjutkan.` : job.status === "UPLOADING" && !Video.busy() ? "Terhenti. Pilih file yang sama untuk melanjutkan." : esc(job.err || "");
  return `<details class="vidbox" ${Video.busy() || (job && job.status !== "COMPLETE") ? "open" : ""}><summary>Upload video</summary>
    <p class="muted">Maks ${p.video_max_mb} MB · gunakan WiFi</p>
    <p id="vidSt-${key}">${st}</p><progress id="vidProg-${key}" max="100" value="${job && job.size ? Math.round(100 * (job.offset || (job.status === "COMPLETE" ? job.size : 0)) / job.size) : 0}" style="width:100%"></progress>
    <div class="btnrow"><button class="sm" data-act="vid-pick" data-key="${key}" ${Video.busy() ? "disabled" : ""}>Pilih video</button>${Video.busy() ? `<button class="sm bad" data-act="vid-cancel">Jeda</button>` : ""}</div></details>`;
}

/* ================= Render ================= */
/* ================= Tab: Pantau (host) ================= */
const dash = { data: null, loading: false, err: "", auto: true, timer: null };
async function loadDash() {
  if (dash.loading || !Sync.enabled()) return;
  dash.loading = true; dash.err = ""; if (tab === "pantau") render();
  try { dash.data = await Sync.call({ action: "dashboard" }); } catch (x) { dash.err = x.message; }
  dash.loading = false; if (tab === "pantau") render();
}
function renderPantau() {
  clearTimeout(dash.timer);
  if (!dash.data && !dash.loading && !dash.err) setTimeout(loadDash, 0);
  if (dash.auto) dash.timer = setTimeout(() => { if (tab === "pantau" && !document.activeElement.matches("input,textarea,select")) loadDash(); }, 60000);
  const d = dash.data;
  let h = `<div class="card"><h2>Pantau</h2>
    ${d ? `<p class="muted code">${esc(d.generated)}</p>` : ""}
    <div class="btnrow"><button class="pri" data-act="dash-refresh" ${dash.loading ? "disabled" : ""}>${dash.loading ? "Memuat…" : "Muat ulang"}</button>
    <label class="chk" style="flex:2"><input type="checkbox" id="dashAuto" ${dash.auto ? "checked" : ""}>Otomatis 1 menit</label></div>
    ${dash.err ? `<p style="color:var(--err)">${esc(dash.err)}</p>` : ""}</div>`;
  if (d && !d.events.length) h += `<div class="card empty">Belum ada data</div>`;
  (d ? d.events : []).forEach((e) => {
    h += `<div class="card"><h2>${esc(e.code)} <span class="pill">${esc(e.jenis || "–")}</span> <span class="pill ${e.status === "Lengkap" ? "ok" : e.status === "Batal" ? "bad" : ""}">${esc(e.status || "–")}</span></h2>
      <p class="muted">${esc(e.tanggal || "")}${e.hujanMulai ? " · hujan " + esc(String(e.hujanMulai).slice(0, 5)) + (e.hujanBerhenti ? "–" + esc(String(e.hujanBerhenti).slice(0, 5)) : "") : ""}${e.curah !== undefined && e.curah !== "" ? " · curah " + esc(e.curah) + " mm" : ""}${e.insiden ? ` · <span style="color:var(--warn)">${e.insiden} insiden</span>` : ""}</p>
      <table><tr><th>Lokasi</th><th>Sampling</th><th class="n">Botol</th><th>FB</th><th class="n">Foto</th><th>Terakhir</th></tr>
      ${e.lokasi.map((l) => `<tr><td><b>${esc(l.lok)}</b>${l.petugas ? `<div class="muted" style="font-size:12px">${esc(l.petugas)}</div>` : ""}</td>
        <td>${l.runoff ? esc(String(l.runoff).slice(0, 5)) + (l.berhenti ? "–" + esc(String(l.berhenti).slice(0, 5)) : "") : "–"}</td>
        <td class="n"><span class="pill ${l.total && l.botol === l.total ? "ok" : l.botol ? "warn" : ""}">${l.botol}/${l.total}</span></td>
        <td>${l.fb ? "✔" : "–"}</td><td class="n">${l.foto || 0}</td><td class="muted" style="font-size:12px">${esc(String(l.update || "").slice(11, 16))}</td></tr>`).join("")}</table></div>`;
  });
  return h;
}
function cardKey(h2) { return tab + ":" + ((h2.childNodes[0] && h2.childNodes[0].textContent) || h2.textContent).replace(/E\d+|·/g, "").trim(); }
function applyCollapse() {
  const c = S.settings.collapsed || {};
  document.querySelectorAll("#app .card > h2:first-child").forEach((h2) => {
    const card = h2.parentElement, shut = !!c[cardKey(h2)];
    card.classList.add("foldable"); card.classList.toggle("collapsed", shut);
    h2.tabIndex = 0; h2.setAttribute("role", "button"); h2.setAttribute("aria-expanded", String(!shut));
  });
}
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && trMenu) { const k = trMenu; trMenu = null; render(); const b = $(`[data-act="tr-menu"][data-k="${k}"]`); if (b) b.focus(); return; }
  const h = ev.target.closest && ev.target.closest("#app .card.foldable > h2");
  if (h && ev.target === h && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); h.click(); }
});
let labelSeq = 0;
function linkLabels() {
  // Hubungkan <label> dengan kontrol di sebelahnya agar setiap isian punya nama yang terbaca pembaca layar.
  document.querySelectorAll("#app label:not([for]):not(.chk)").forEach((lb) => {
    if (lb.querySelector("input,select,textarea")) return;
    let n = lb.nextElementSibling; if (!n) return;
    const ctl = n.matches("input,select,textarea") ? n : n.querySelector("input,select,textarea");
    if (!ctl) return;
    if (!ctl.id) ctl.id = "f" + ++labelSeq;
    lb.htmlFor = ctl.id;
  });
}
function needsOnboard() { return !S.settings.project && !S.settings.localMode; }
function render() {
  mergeProjEvents();
  renderHeader();
  const map = { lapangan: renderLapangan, event: renderEvent, traffic: renderTraffic, jadwal: renderJadwal, setelan: renderSetelan, pantau: renderPantau };
  document.body.classList.toggle("onboard", needsOnboard());
  if (needsOnboard()) { $("#app").innerHTML = renderOnboard(); $("#timerbar").style.display = "none"; return; }
  $("#app").innerHTML = map[tab]();
  if (tab === "lapangan") loadThumbs();
  applyCollapse(); linkLabels();
  tick();
}
async function loadThumbs() {
  for (const img of document.querySelectorAll("img[data-foto]")) { const b = await Store.fotoGet(img.dataset.foto); if (b) img.src = URL.createObjectURL(b); }
}

/* ================= Binding ================= */
function resolve(target) {
  const p = target.split(":");
  if (p[0] === "ev") return { obj: S.events[p[1]], f: p[2] };
  if (p[0] === "lokasi") return { obj: S.lokasi[p[1]], f: p[2] };
  if (p[0] === "iv") return { obj: S.lokasi[p[1]].intervals[p[2]], f: p[3], parent: S.lokasi[p[1]] };
  if (p[0] === "fb") return { obj: S.fb[p[1]], f: p[2] };
  if (p[0] === "ah") return { obj: S.ah[p[1]], f: p[2] };
  if (p[0] === "tr") return { obj: S.traffic[p[1]], f: p[2] };
  if (p[0] === "set") return p.length === 3 ? { obj: S.settings[p[1]], f: p[2], set: true } : { obj: S.settings, f: p[1], set: true };
}
function applyBind(el, b) {
  const r = resolve(b); if (!r || !r.obj) return null;
  r.obj[r.f] = el.type === "checkbox" ? el.checked : el.value.trim ? (r.set ? el.value.trim() : el.value) : el.value;
  if (!r.set) touch(r.parent || r.obj);
  save(); return r;
}
document.addEventListener("change", (ev) => {
  const el = ev.target, b = el.dataset.bind;
  if (el.dataset.person && el.value === "__new__") {
    const n = (prompt("Nama anggota:") || "").trim();
    if (!n || !canEditLists()) { render(); return; }
    addName(n); const r = resolve(b); r.obj[r.f] = n; touch(r.parent || r.obj); save(); render(); return;
  }
  if (b) {
    applyBind(el, b);
    if (/^ev:.*:jenis$/.test(b) || /^set:(ahLok|titik|endpoint|pin)/.test(b)) render();
    if (/^ev:.*:jenis$/.test(b)) pushProjEvents().catch((x) => toast("Jenis event belum terkirim ke tim: " + x.message));
    return;
  }
  if (el.dataset.act === "kond") {
    const L = ensureLok(S.settings.cur.ev, curLok()), v = el.value, fid = el.dataset.fid || "kondLok", cur = Array.isArray(L[fid]) ? L[fid] : [];
    L[fid] = el.checked ? [...new Set([...cur, v])] : cur.filter((x) => x !== v); touch(L); save();
  }
  if (el.dataset.tpl || el.dataset.tplLines) { tplChange(el); render(); return; }
  if (el.dataset.lokI != null) {
    if (!lokEdit) lokEdit = JSON.parse(JSON.stringify(lokDefs()));
    const x = lokEdit[+el.dataset.lokI]; x[el.dataset.lokF] = el.type === "checkbox" ? el.checked : el.value.trim(); render(); return;
  }
  if (el.id === "dashAuto") { dash.auto = el.checked; render(); return; }
  if (el.id === "jdSaya") { S.settings.saya = el.value; jd.sel = null; save(); render(); return; }
  if (el.id === "selEvent") { S.settings.cur.ev = el.value; save(); render(); }
  if (el.id === "selLok") { S.settings.cur.lok = el.value; save(); render(); }
});
document.addEventListener("input", (ev) => {
  const el = ev.target, b = el.dataset.bind;
  if (!b || el.type === "checkbox" || el.tagName === "SELECT") return;
  applyBind(el, b);
  if (/^ah:[^:]+:(volume|diam|alat)$/.test(b)) {
    const a = S.ah[b.split(":")[1]], x = $("#ahCalc"); if (x) x.innerHTML = rainText(a);
    if (b.endsWith(":diam")) S.settings.diamHujan = a.diam; if (b.endsWith(":alat")) S.settings.alatHujan = a.alat;
  }
  const m = b.match(/^iv:([^:]+):([^:]+):(V|t)$/);
  if (m) { const x = S.lokasi[m[1]].intervals[m[2]], q = num(x.V) && num(x.t) ? num(x.V) / num(x.t) : null, out = $("#q-" + m[2]); if (out) out.value = q != null ? fmtN(q, 4) : ""; }
});

/* ================= Aksi ================= */
let sw = null; const ivOpen = new Set();
function download(name, data, type = "text/csv;charset=utf-8") { const a = document.createElement("a"); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
function exportObj() { return { app: "log-sampling-mp", version: 2, device: S.settings.device, exportedAt: nowIso(), events: S.events, lokasi: S.lokasi, fb: S.fb, ah: S.ah, insiden: S.insiden, foto: S.foto.map((f) => Object.assign({}, f)), traffic: S.traffic }; }
document.addEventListener("click", async (ev) => {
  unlockAudio();
  if (ev.target.id === "logModal") { ev.target.close(); return; }
  const fh = ev.target.closest("#app .card.foldable > h2");
  if (fh) fh.setAttribute("aria-expanded", String(fh.parentElement.classList.contains("collapsed")));
  if (fh && !ev.target.closest("button,a,input,select")) {
    const k = cardKey(fh); S.settings.collapsed = S.settings.collapsed || {};
    if (fh.parentElement.classList.toggle("collapsed")) S.settings.collapsed[k] = true; else delete S.settings.collapsed[k];
    Store.save(S); return;
  }
  const nb = ev.target.closest("nav button");
  if (nb) { tab = nb.dataset.tab; render(); window.scrollTo(0, 0); return; }
  const el = ev.target.closest("[data-act]"); if (!el || el.tagName === "INPUT") return;
  const act = el.dataset.act, e = curEv(), lok = curLok();
  if (act.startsWith("tpl-")) { await tplAction(act, el); return; }
  if (act === "theme") { const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; const r = document.documentElement; r.classList.add("no-trans"); r.dataset.theme = t; void r.offsetHeight; requestAnimationFrame(() => r.classList.remove("no-trans")); localStorage.setItem("tema", t); renderHeader(); return; }
  if (el.tagName === "A") ev.preventDefault();
  switch (act) {
    case "new-event": {
      if (!projEventsCanEdit()) { toast("Event dibuat oleh host"); break; }
      const code = nextEventCode();
      S.events[code] = { code, pid: uid(), jenis: "Reguler", tanggal: fmtD(nowIso()), status: "Berjalan", created: nowIso(), updated: nowIso() };
      el.disabled = true; creatingEv = code;
      try { await pushProjEvents(); } catch (x) { creatingEv = ""; delete S.events[code]; el.disabled = false; toast("Gagal membuat event: " + x.message); break; }
      creatingEv = "";
      S.settings.cur.ev = code; save(); tab = "event"; render(); toast(code + " dibuat"); break;
    }
    case "pick-event": S.settings.cur.ev = el.dataset.ev; save(); render(); break;
    case "jd-week": { const b = jd.start || weekStart(new Date()); jd.start = new Date(b.getFullYear(), b.getMonth(), b.getDate() + +el.dataset.d); jd.sel = null; render(); break; }
    case "jd-cell": { const n = el.dataset.n, d = el.dataset.d, x = jdGet(n, d); if (jd.sel && jd.sel.n === n && jd.sel.d === d) { jd.sel = null; render(); break; } jd.sel = { n, d }; jd.mode = x && x.status === "jam" ? "jam" : ""; render(); const ed = $(".jdedit"); if (ed) ed.scrollIntoView({ block: "nearest" }); break; }
    case "jd-set": { if (!jd.sel) break; const s = el.dataset.s; if (s === "jam") { jd.mode = "jam"; render(); const m = $("#jdMulai"); if (m) m.focus(); break; } jdSet(jd.sel.n, jd.sel.d, s); jd.sel = null; jd.mode = ""; render(); toast(s ? "Bisa seharian tersimpan" : "Dikosongkan"); break; }
    case "jd-save-jam": { const m = $("#jdMulai").value, s2 = $("#jdSelesai").value; if (!m || !s2 || m >= s2) { toast("Jam selesai harus setelah jam mulai"); break; } jdSet(jd.sel.n, jd.sel.d, "jam", m, s2); jd.sel = null; jd.mode = ""; render(); toast("Tersimpan: " + m + "–" + s2); break; }
    case "jd-view": S.settings.jdView = el.dataset.v; jd.sel = null; save(); render(); break;
    case "jd-month": { const b = jdMonthStart(); jd.month = new Date(b.getFullYear(), b.getMonth() + +el.dataset.d, 1); jd.day = null; jd.sel = null; render(); break; }
    case "jd-day": jd.day = jd.day === el.dataset.d ? null : el.dataset.d; jd.sel = null; render(); break;
    case "pet-toggle": { const L = ensureLok(e.code, lok), cur = petugasOf(L), n = el.dataset.n; L.petugas = cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n]; touch(L); save(); render(); break; }
    case "pet-new": { const n = (prompt("Nama petugas:") || "").trim(); if (!n) break; await addName(n); const L = ensureLok(e.code, lok); if (!petugasOf(L).includes(n)) L.petugas = [...L.petugas, n]; touch(L); save(); render(); break; }
    case "jd-close": jd.sel = null; jd.mode = ""; render(); break;
    case "stamp": { const r = resolve(el.dataset.target); r.obj[r.f] = nowIso(); touch(r.parent || r.obj); save(); buzz(40); render(); break; }
    case "edit-time": {
      const r = resolve(el.dataset.target), old = r.obj[r.f];
      const v = prompt("Ubah jam (JJ:MM:DD). Kosongkan untuk menghapus.", fmtT(old));
      if (v === null) break;
      if (v.trim() === "") { if (confirm("Hapus jam ini?")) { delete r.obj[r.f]; delete r.obj[r.f + "Edit"]; } }
      else {
        const m = v.trim().match(/^(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?$/);
        if (!m) { toast("Format jam salah. Contoh 14:07:30"); break; }
        const d = new Date(old || nowIso()); d.setHours(+m[1], +m[2], +(m[3] || 0), 0);
        r.obj[r.f] = d.toISOString(); r.obj[r.f + "Edit"] = true;
      }
      touch(r.parent || r.obj); save(); render(); break;
    }
    case "gps": {
      el.disabled = true; el.textContent = "Mencari…";
      try { const g = await getGPS(), L = ensureLok(e.code, lok); L.gps = g; touch(L); save(); toast(`GPS tersimpan (±${g.acc} m)`); } catch (x) { toast(x.message); }
      render(); break;
    }
    case "runoff-start": {
      const L = ensureLok(e.code, lok); L.runoffMulai = nowIso(); if (!isKontrol(lok) && !L.vidMulai) L.vidMulai = L.runoffMulai; touch(L);
      save(); buzz([60, 60, 60]); beep(2, 660); render(); toast("Timer berjalan"); break;
    }
    case "take": {
      const L = ensureLok(e.code, lok), iv = L.intervals[el.dataset.iv];
      iv.aktual = nowIso(); tpl().botol.forEach((b) => (iv["botol_" + b] = true)); touch(L); save(); buzz(50);
      toast(`${sampleCode(e.code, lok, el.dataset.iv)} tercatat ${fmtT(iv.aktual)}`); render(); break;
    }
    case "sw": {
      const L = ensureLok(e.code, lok), fid = el.dataset.f || "t", key = L.id + ":" + el.dataset.iv + ":" + fid;
      if (sw && sw.key === key) { L.intervals[el.dataset.iv][fid] = String(round((Date.now() - sw.start) / 1000, 1)); sw = null; touch(L); save(); }
      else sw = { key, start: Date.now() };
      render(); break;
    }
    case "add-iv": { const L = ensureLok(e.code, lok), all = ivList(e.code, lok), c = "T" + (minOf(all[all.length - 1]) + (+tpl().ftTambah || 30)); L.extra.push(c); L.intervals[c] = { code: c }; touch(L); save(); render(); break; }
    case "ah-open": { const ah = ensureAH(e.code); ah.lok = lok; ah.buka = nowIso(); touch(ah); save(); buzz(40); render(); toast("Penampung dibuka"); break; }
    case "add-ins": S.insiden.push({ id: uid(), ev: e.code, lok, jam: nowIso(), kode: $("#insKode").value, jenis: $("#insJenis").value, tindakan: $("#insTindakan").value, by: S.settings.device }); save(); render(); toast("Insiden dicatat"); break;
    case "del-ins": if (confirm("Hapus insiden ini?")) { S.insiden = S.insiden.filter((i) => i.id !== el.dataset.id); save(); render(); } break;
    case "foto": pendingFoto = { ev: e.code, lok, jenis: $("#fotoJenis").value }; getGPS().catch(() => {}); $(el.dataset.src === "cam" ? "#fotoCam" : "#fotoInput").click(); break;
    case "retry-foto": Sync.retryPhoto(el.dataset.id); render(); break;
    case "del-foto": {
      const f = S.foto.find((x) => x.id === el.dataset.id);
      if (f && confirm(f.status === "COMPLETE" ? "Hapus foto dari HP ini? (salinan di Drive tetap ada)" : "Foto ini BELUM terkirim. Hapus permanen?")) { await Store.fotoDel(f.id); S.foto = S.foto.filter((x) => x.id !== f.id); save(); render(); }
      break;
    }
    case "tr-clock": { const T = ensureTraffic(e.code, curLok()), c = T.clock || (T.clock = { acc: 0, start: null }); if (c.start) { c.acc += Date.now() - c.start; c.start = null; } else c.start = Date.now(); touch(T); save(); render(); break; }
    case "tr-reset": { const T = ensureTraffic(e.code, curLok()); if (confirm("Stop dan kembalikan waktu video ke 00:00? Hitungan yang sudah ada tidak dihapus.")) { T.clock = { acc: 0, start: null }; touch(T); save(); render(); } break; }
    case "tr-menu": trMenu = trMenu === el.dataset.k ? null : el.dataset.k; render(); { const p = $(".tpop button"); if (p) p.focus(); } break;
    case "tr-hide": { const h = S.settings.trHide || (S.settings.trHide = {}); h[el.dataset.k] = true; if (!trShown().length) delete h[el.dataset.k]; trMenu = null; save(); render(); break; }
    case "tr-showall": S.settings.trHide = {}; save(); render(); break;
    case "ah-lok": {
      if (!canEditLists()) break;
      const l = el.dataset.lok; if (l === collectorLok()) break;
      el.disabled = true;
      try { await saveLokEdit(); const t = clone(tpl()); t.airHujanLokasi = l; if (S.settings.project) await Sync.updateConfig({ template: t }); else S.settings.template = t; if (tplEdit) tplEdit.airHujanLokasi = l; _tplCache = null; save(); render(); toast(`Air hujan & curah hujan dicatat di ${l}`); }
      catch (x) { el.disabled = false; toast(x.message); }
      break;
    }
    case "tr-view": S.settings.trView = el.dataset.v; save(); { const e2 = curEv(); if (e2) trUpdate(ensureTraffic(e2.code, curLok())); } break;
    case "tr-step": S.settings.trStep = +el.dataset.n; save(); render(); break;
    case "tally": { const T = ensureTraffic(e.code, curLok()), seg = trSegAt(trElapsed(T)); trEnsureSeg(T, seg); T.log.push({ seg, k: el.dataset.k, d: trStep(), t: Date.now() }); touch(T); save(); tallyFeedback(el); trUpdate(T); break; }
    case "tally-minus": { const T = ensureTraffic(e.code, curLok()), k = el.dataset.k, C = trCounts(T), cur = trSegAt(trElapsed(T));
      const i0 = Math.max(T.segs.indexOf(cur), T.segs.length - 1); let seg = null;
      for (let i = Math.min(i0, T.segs.length - 1); i >= 0; i--) if (C[T.segs[i]][k] > 0) { seg = T.segs[i]; break; }
      if (!seg) { trMenu = null; render(); toast(`${esc(kendName(k))} masih 0`); break; }
      T.log.push({ seg, k, d: -Math.min(trStep(), C[seg][k]), t: Date.now() }); touch(T); save(); buzz([20, 40, 20]); trMenu = null; render(); toast(`${esc(kendName(k))} −${-T.log[T.log.length - 1].d} (${seg} mnt)`); break; }
    case "speed": {
      const T = ensureTraffic(e.code, curLok());
      if (!swSpeed) swSpeed = Date.now();
      else { const det = (Date.now() - swSpeed) / 1000, j = num(T.jarak) || 20; T.speeds.push({ id: uid(), k: $("#spKend").value, det, jarak: j, kmh: (j / det) * 3.6 }); swSpeed = null; touch(T); save(); }
      render(); break;
    }
    case "del-speed": { const T = ensureTraffic(e.code, curLok()); T.speeds = T.speeds.filter((x) => x.id !== el.dataset.id); touch(T); save(); render(); break; }
    case "sync-now": Sync.schedule(0); toast("Mengirim…"); break;
    case "test-server": {
      el.disabled = true;
      try { await Sync.test(); toast("Tersambung sebagai " + S.settings.project.role); Sync.schedule(0); render(); } catch (x) { toast("Gagal: " + x.message); }
      el.disabled = false; break;
    }
    case "csv": download(`${el.dataset.t}_${fmtD(nowIso())}.csv`, toCSV(tables()[el.dataset.t])); break;
    case "export-json": download(`sampling_${S.settings.device}_${fmtD(nowIso())}.json`, JSON.stringify(exportObj(), null, 1), "application/json"); break;
    case "share-json": {
      const f = new File([JSON.stringify(exportObj())], `sampling_${S.settings.device}_${fmtD(nowIso())}.json`, { type: "application/json" });
      if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: "Data sampling" }); } catch (x) {} } else toast("Bagikan tidak didukung. Pakai Ekspor JSON.");
      break;
    }
    case "import-json": $("#importInput").click(); break;
    case "dl-foto": for (const f of S.foto.filter((x) => !x.remote)) { const b = await Store.fotoGet(f.id); if (b) { download(f.nama, b); await new Promise((r) => setTimeout(r, 400)); } } break;
    case "copy-status": { const t = statusText(el.dataset.k); try { await navigator.clipboard.writeText(t); toast("Disalin. Tempel di grup WhatsApp."); } catch (x) { prompt("Salin teks ini:", t); } break; }
    case "del-event": {
      const c = S.settings.cur.ev; if (!c) break;
      const host = S.settings.project && S.settings.project.role === "host";
      if (host) {
        if ((prompt(`Hapus event ${c} untuk seluruh tim?\n\nEvent hilang dari HP semua anggota dan dari Pantau. Di spreadsheet, barisnya dipindah ke sheet "EVENT DIHAPUS"; foto/videonya dipindah ke folder _DIHAPUS di Drive.\n\nKetik HAPUS untuk melanjutkan.`) || "").trim().toUpperCase() !== "HAPUS") { toast("Dibatalkan"); break; }
        el.disabled = true;
        try { const j = await Sync.call({ action: "deleteEvents", codes: [c] }); S.settings.project = Object.assign(j.project, { role: "host" }); } catch (x) { el.disabled = false; toast("Gagal menghapus di server: " + x.message); break; }
        delLocalEvent(c); dash.data = null; save(); render(); toast(c + " dihapus untuk seluruh tim"); break;
      }
      const unsent = Sync.enabled() && (Sync.status.pendingData || Sync.status.pendingFoto);
      if (!confirm(`Hapus ${c} dari HP ini?${unsent ? " Masih ada data/foto yang BELUM terkirim!" : ""} Data di server tidak ikut terhapus.`)) break;
      delLocalEvent(c); save(); render(); break;
    }
    case "wipe": {
      const host = S.settings.project && S.settings.project.role === "host";
      if (host) {
        const all = confirm("Hapus juga SEMUA event di server untuk seluruh tim?\n\nOK = hapus di server juga (hilang dari Pantau dan HP semua anggota; baris spreadsheet dipindah ke sheet \"EVENT DIHAPUS\", foto/video ke folder _DIHAPUS).\nBatal = lanjut pilih hapus hanya di HP ini.");
        if (all) {
          if ((prompt("Ketik HAPUS untuk menghapus semua event seluruh tim.") || "").trim().toUpperCase() !== "HAPUS") { toast("Dibatalkan"); break; }
          el.disabled = true;
          try { const j = await Sync.call({ action: "deleteEvents", all: true }); S.settings.project = Object.assign(j.project, { role: "host" }); } catch (x) { el.disabled = false; toast("Gagal menghapus di server: " + x.message); break; }
          dash.data = null;
        } else if (!confirm("Hapus SEMUA data hanya di HP ini? Data di server tidak ikut terhapus.")) break;
      } else if (!confirm("Hapus SEMUA data di HP ini? Data di server tidak ikut terhapus.") || !confirm("Yakin? Data yang belum terkirim akan hilang.")) break;
      const keep = S.settings, keepJd = S.jadwal; S = defaultState(); S.jadwal = keepJd || {}; S.settings = Object.assign(S.settings, { nama: keep.nama, titik: keep.titik, device: keep.device, endpoint: keep.endpoint, pin: keep.pin, project: keep.project, localMode: keep.localMode, ahLok: keep.ahLok, jarak: keep.jarak, template: keep.template, lokasiList: keep.lokasiList, saya: keep.saya });
      await Store.fotoClear(); Sync.setState(S); save(); render(); break;
    }
    case "test-tally": tallyFeedback(el); if (+S.settings.getarTally && !vib(+S.settings.getarTally)) toast(canVibrate ? "Getar diblokir. Cek mode senyap, getaran sentuh di pengaturan HP, atau pakai Chrome" : "Browser ini tidak mendukung getar"); break;
    case "ob-change-id": obPrefill = ""; render(); break;
    case "copy-invite": {
      const p = S.settings.project; if (!p) break;
      let link = location.origin + location.pathname + "?proyek=" + encodeURIComponent(p.id);
      if (S.settings.endpoint && S.settings.endpoint !== CONFIG.SERVER_URL) link += "&server=" + encodeURIComponent(S.settings.endpoint);
      try { await navigator.clipboard.writeText(link); toast("Link undangan disalin. Kirim PIN tim secara terpisah."); } catch (x) { prompt("Salin link ini:", link); }
      break;
    }
    case "dash-refresh": loadDash(); break;
    case "iv-open": case "iv-jump": { const L = ensureLok(e.code, lok), c = el.dataset.iv; if (!L.intervals[c].aktual) ivOpen.add(L.id + c); render(); setTimeout(() => { const x = $("#iv-" + c); if (x) x.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); }, 0); break; }
    case "show-log": showLog(); break;
    case "close-log": $("#logModal").close(); break;
    case "ob-mode": obMode = el.dataset.m; render(); break;
    case "add-name": { const n = $("#newName").value.trim(); if (!n) break; await addName(n); render(); break; }
    case "del-name": {
      const n = el.dataset.n; if (!canEditLists() || !confirm(`Hapus "${n}" dari daftar?`)) break;
      const p = S.settings.project;
      if (p) { try { await Sync.updateConfig({ tim: (p.tim || []).filter((x) => x !== n) }); } catch (x) { toast(x.message); } }
      else S.settings.nama = S.settings.nama.filter((x) => x !== n);
      save(); render(); break;
    }
    case "lok-add": {
      const kode = $("#newLokKode").value.trim().toUpperCase(), titik = $("#newLokTitik").value.trim(), kontrol = $("#newLokKontrol").checked;
      if (!/^[A-Z0-9]{1,8}$/.test(kode)) { toast("Kode 1–8 huruf besar/angka, tanpa spasi/tanda hubung"); break; }
      if (!lokEdit) lokEdit = JSON.parse(JSON.stringify(lokDefs()));
      if (lokEdit.some((x) => x.kode === kode)) { toast("Kode sudah ada"); break; }
      lokEdit.push({ kode, titik, kontrol }); render(); break;
    }
    case "lok-del": {
      if (!lokEdit) lokEdit = JSON.parse(JSON.stringify(lokDefs()));
      if (lokEdit.length <= 1) { toast("Minimal satu lokasi"); break; }
      lokEdit.splice(+el.dataset.i, 1); render(); break;
    }
    case "lok-cancel": lokEdit = null; render(); break;
    case "lok-save": {
      el.disabled = true;
      try { await saveLokEdit(); render(); toast("Daftar lokasi tersimpan"); } catch (x) { toast(x.message); el.disabled = false; }
      break;
    }
    case "ob-open": S.settings.localMode = false; render(); break;
    case "ob-local": S.settings.localMode = true; save(); tab = "lapangan"; render(); break;
    case "ob-join": case "ob-create": {
      const srvIn = $("#obServer");
      if (srvIn && srvIn.value.trim()) S.settings.endpoint = srvIn.value.trim();
      el.disabled = true; const label = el.textContent; el.textContent = "Menghubungi server…";
      try {
        if (act === "ob-join") {
          const id = $("#obId").value.trim(), pin = $("#obPin").value;
          if (!id || !pin) throw new Error("Isi ID proyek dan PIN");
          await Sync.login(id, pin);
        } else {
          const f = { nama: $("#obNama").value.trim(), id: $("#obId").value.trim(), pinTim: $("#obPinTim").value, pinHost: $("#obPinHost").value, folderUrl: $("#obFolder").value.trim() };
          if (!f.nama || !f.id || !f.pinTim || !f.pinHost || !f.folderUrl) throw new Error("Lengkapi semua isian");
          await Sync.create(f);
        }
        const pj = S.settings.project;
        if (pj.role === "host" && !(pj.lokasi && pj.lokasi.length)) {
          try { await Sync.updateConfig(Object.assign({ lokasi: S.settings.lokasiList || DEFAULT_LOKS }, !(pj.tim && pj.tim.length) && S.settings.nama.length ? { tim: S.settings.nama } : {})); } catch (x) {}
        }
        S.settings.localMode = false; obPrefill = ""; save(); tab = "lapangan"; render();
        toast(`Tergabung ke ${S.settings.project.nama} sebagai ${S.settings.project.role}`);
      } catch (x) {
        el.disabled = false; el.textContent = label; toast(x.message);
        if (x.code === "NO_FOLDER_ACCESS" && x.data && x.data.serverEmail) {
          const box = $("#obHelp");
          if (box) box.innerHTML = `<div class="banner">Server belum bisa menulis ke folder itu. Buka folder di Google Drive → Bagikan → tambahkan <b class="code">${esc(x.data.serverEmail)}</b> sebagai <b>Editor</b> (atau ubah akses umum menjadi "Anyone with the link: Editor"), lalu tekan Buat proyek lagi.</div>`;
        }
      }
      break;
    }
    case "del-project": {
      const p = S.settings.project, pin = ($("#delPin") || {}).value || "";
      if (!p || p.role !== "host") break;
      if (!pin) { toast("Ketik PIN host dulu"); $("#delPin").focus(); break; }
      if (!confirm(`Hapus proyek ${p.id} secara permanen untuk seluruh tim? Data di HP ini juga dihapus.`)) break;
      el.disabled = true;
      try { await Sync.call({ action: "deleteProject", confirmPin: pin }); } catch (x) { el.disabled = false; toast(x.message); break; }
      const keep = S.settings; S = defaultState(); S.settings.device = keep.device; S.settings.endpoint = keep.endpoint;
      await Store.fotoClear(); Sync.setState(S); save(); tab = "lapangan"; render(); toast(`Proyek ${p.id} dihapus`); break;
    }
    case "leave-project": {
      const unsent = Sync.status.pendingData || Sync.status.pendingFoto;
      if (!confirm(`Keluar dari proyek ${S.settings.project.id}?${unsent ? " Masih ada data/foto yang BELUM terkirim dan tidak akan dikirim sampai kamu gabung lagi." : ""} Data di HP ini tetap tersimpan.`)) break;
      S.settings.project = null; S.settings.pin = ""; S.settings.localMode = false; save(); render(); break;
    }
    case "host-save": {
      const changes = { izin_foto: $("#hFoto").checked, izin_video: $("#hVideo").checked, video_max_mb: +$("#hMax").value, link_video_luar: $("#hLink").value.trim() };
      const np = $("#hPin").value; if (np) changes.pin_tim_baru = np;
      el.disabled = true;
      try { await Sync.updateConfig(changes); toast(np ? "Tersimpan. Beritahu tim PIN yang baru." : "Pengaturan proyek tersimpan"); render(); }
      catch (x) { toast(x.message); el.disabled = false; }
      break;
    }
    case "vid-pick": vidKey = el.dataset.key; $("#videoInput").click(); break;
    case "vid-cancel": Video.cancel(); break;
    case "test-alarm": { beep(2); const ok = S.settings.getar ? vib([200, 100, 200]) : true; toast(!ok ? (canVibrate ? "Bunyi diputar, tapi getar diblokir. Cek mode senyap/hemat baterai atau pakai Chrome" : "Bunyi diputar. Browser ini tidak mendukung getar") : "Kalau tidak terdengar, cek volume dan mode senyap"); break; }
  }
});

/* ================= Foto & impor ================= */
const onFotoPicked = async (ev) => {
  const file = ev.target.files[0]; ev.target.value = "";
  if (!file || !pendingFoto) return;
  const ctx = pendingFoto; pendingFoto = null;
  try {
    const blob = await processPhoto(file), id = uid(), jam = nowIso();
    const n = S.foto.filter((f) => f.ev === ctx.ev && f.lok === ctx.lok && f.jenis === ctx.jenis).length + 1;
    const slug = ctx.jenis.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/-+$/, "");
    const fix = lastFix && Date.now() - new Date(lastFix.t) < 5 * 60000 ? lastFix : null;
    await Store.fotoPut(id, blob);
    S.foto.push({ id, ev: ctx.ev, lok: ctx.lok, jenis: ctx.jenis, jam, nama: `${ctx.ev}-${ctx.lok}-FOTO-${slug}-${n}.jpg`, lat: fix ? fix.lat : null, lon: fix ? fix.lon : null, status: "QUEUED" });
    save(); render(); toast("Foto tersimpan di HP" + (Sync.enabled() ? ", akan dikirim" : ""));
  } catch (x) { toast(x.message); }
};
$("#fotoInput").addEventListener("change", onFotoPicked);
$("#fotoCam").addEventListener("change", onFotoPicked);
let vidKey = "";
$("#videoInput").addEventListener("change", async (ev) => {
  const file = ev.target.files[0]; ev.target.value = ""; if (!file || !vidKey) return;
  const key = vidKey, [evc, lok] = [key.slice(0, key.lastIndexOf("-")), key.slice(key.lastIndexOf("-") + 1)];
  const setSt = (t) => { const x = $("#vidSt-" + key); if (x) x.innerHTML = t; };
  const prog = (done, tot) => { const pr = $("#vidProg-" + key); if (pr) pr.value = Math.round((100 * done) / tot); setSt(`Mengunggah ${(done / 1048576).toFixed(0)} / ${(tot / 1048576).toFixed(0)} MB…`); };
  render(); setSt("Menyiapkan upload…");
  try {
    const job = await Video.upload(file, { key, ev: evc, lok, name: videoName(evc, lok) }, prog);
    const L = ensureLok(evc, lok); L.video = "Terunggah lewat aplikasi"; L.link = job.link; touch(L); save();
    toast("Video terunggah"); render();
  } catch (x) { toast(x.message); render(); }
});
$("#importInput").addEventListener("change", async (ev) => {
  const file = ev.target.files[0]; ev.target.value = ""; if (!file) return;
  try {
    const d = JSON.parse(await file.text()); if (d.app !== "log-sampling-mp") throw new Error("Bukan file dari aplikasi ini");
    let n = 0;
    const mergeMap = (dst, src) => { for (const k in src || {}) { const a = dst[k], b = src[k]; if (!a || (b.updated || "") >= (a.updated || "")) { dst[k] = b; n++; } } };
    mergeMap(S.events, d.events); mergeMap(S.lokasi, d.lokasi); mergeMap(S.fb, d.fb); mergeMap(S.ah, d.ah); mergeMap(S.traffic, d.traffic);
    const ids = new Set(S.insiden.map((i) => i.id)); (d.insiden || []).forEach((i) => { if (!ids.has(i.id)) { S.insiden.push(i); n++; } });
    const fids = new Set(S.foto.map((f) => f.id)); (d.foto || []).forEach((f) => { if (!fids.has(f.id)) S.foto.push(Object.assign({}, f, { remote: true })); });
    if (!S.settings.cur.ev) S.settings.cur.ev = Object.keys(S.events).sort().pop() || "";
    save(); render(); toast(`Impor selesai: ${n} data digabung`);
  } catch (x) { toast("Impor gagal: " + x.message); }
});

/* ================= Timer ================= */
const fired = new Set();
function tick() {
  const bar = $("#timerbar"), e = curEv(), L = e ? S.lokasi[lokKey(e.code, curLok())] : null;
  const trc = $("#trClock"); if (trc && e) { const T = S.traffic[e.code + "-" + curLok()] || ensureTraffic(e.code, curLok()), ms = trElapsed(T); trc.textContent = fmtDur(ms / 1000); const sl = $("#trSegLbl"); if (sl) sl.textContent = `Masuk segmen ${trSegAt(ms).replace("-", "–")} mnt`; }
  const running = L && L.runoffMulai && !L.runoffBerhenti;
  if (!running) { bar.style.display = "none"; wantWake(false); updAH(); return; }
  wantWake(true);
  ensureLok(e.code, curLok());
  const el = (Date.now() - new Date(L.runoffMulai)) / 1000, list = ivList(e.code, curLok()), next = list.find((c) => !(L.intervals[c] || {}).aktual);
  let sub = "Semua interval terambil", cls = "";
  if (next) {
    const rem = minOf(next) * 60 - el;
    sub = rem > 0 ? `Interval berikutnya: ${next} · ${fmtDur(rem)} lagi` : `Waktunya ${next} · lewat ${fmtDur(-rem)}`;
    cls = rem <= 0 ? "due" : rem <= 30 ? "soon" : "";
    const kw = L.id + next + "w", kd = L.id + next + "d";
    if (rem <= 30 && rem > 0 && !fired.has(kw)) { fired.add(kw); beep(1, 660); buzz(200); }
    if (rem <= 0 && rem > -5 && !fired.has(kd)) { fired.add(kd); beep(3, 990); buzz([300, 150, 300, 150, 300]); }
  }
  bar.className = cls; bar.style.display = "block";
  const rc = $("#runoffClock"); if (rc) rc.textContent = fmtDur(el);
  bar.innerHTML = `<div class="tb"><div class="tl"><span class="lbl">Durasi berjalan</span><span class="big">${fmtDur(el)}</span><span class="sub">${sub}</span></div><button class="stop" data-act="stamp" data-target="lokasi:${L.id}:runoffBerhenti">Berhenti</button></div>`;
  updAH();
}
function updAH() {
  const e = curEv(); if (!e) return; const ah = S.ah[e.code + "-AH"], sp = $("#ahRem");
  if (!ah || !ah.buka || ah.tutup) return;
  const rem = 1200 - (Date.now() - new Date(ah.buka)) / 1000;
  if (sp) { sp.textContent = rem > 0 ? "sisa " + fmtDur(rem) : "waktunya tutup!"; sp.className = "pill " + (rem <= 0 ? "bad" : ""); }
  if (rem <= 0 && !fired.has(ah.id) && collectorLok() === curLok()) { fired.add(ah.id); beep(3, 520); buzz([400, 200, 400]); toast("20 menit: tutup collector air hujan"); }
}

/* ================= Mulai ================= */
function fillIcons(root) { (root || document).querySelectorAll("[data-ic]").forEach((el) => { if (!el.firstChild) el.innerHTML = ic(el.dataset.ic); }); }
(async function start() {
  fillIcons();
  try {
    const st = await Store.load();
    if (st) {
      const d = defaultState();
      S = Object.assign(d, st);
      S.settings = Object.assign(d.settings, st.settings || {});
      if (!S.sync) S.sync = { sent: {} };
      S.foto.forEach((f) => { if (!f.status && !f.remote) f.status = "QUEUED"; });
    }
  } catch (e) { toast("Gagal membuka data: " + e.message); }
  if (!S.settings.cur.ev) S.settings.cur.ev = Object.keys(S.events).sort().pop() || "";
  if (!S.settings.lokasiList) S.settings.lokasiList = DEFAULT_LOKS.map((x) => Object.assign({}, x, { titik: (S.settings.titik || {})[x.kode] || x.titik }));
  if (!lokList().includes(curLok())) S.settings.cur.lok = lokList()[0];
  if (!S.settings.template && S.settings.ahLok && S.settings.ahLok !== "LLR") S.settings.template = { airHujanLokasi: S.settings.ahLok };
  const applySetupHash = () => {
    const q = new URLSearchParams(location.hash.slice(1)), qs = new URLSearchParams(location.search), hs = q.get("server") || qs.get("server"), pid = q.get("proyek") || qs.get("proyek");
    if (!hs && !pid) return false;
    history.replaceState(null, "", location.pathname);
    if (hs) {
      if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(hs)) { setTimeout(() => toast("Link tidak valid"), 300); return false; }
      S.settings.endpoint = hs;
    }
    if (pid) {
      if (S.settings.project && S.settings.project.id !== pid.toUpperCase()) { setTimeout(() => toast(`Kamu masih di proyek ${S.settings.project.id}. Keluar dulu di Setelan untuk gabung ${pid}.`), 300); }
      else if (!S.settings.project) { S.settings.localMode = false; obMode = "join"; obPrefill = pid.toUpperCase(); setTimeout(() => toast("Ketik PIN tim untuk bergabung"), 300); }
    }
    Store.save(S); return true;
  };
  applySetupHash();
  window.addEventListener("hashchange", () => { if (applySetupHash()) render(); });
  Store.onSaved = () => renderHeader();
  Sync.init(S, records, () => { renderHeader(); if ($("#logModal") && $("#logModal").open) showLog(); if (tab === "setelan" && $("#syncCard")) { const c = $("#syncCard"), col = c.classList.contains("collapsed"); c.outerHTML = renderSyncCard(); if (col) $("#syncCard").classList.add("collapsed"); } });
  render();
  Store.save(S);
  if (Store.status.migrated) toast("Data v0.1 dipindahkan ke penyimpanan baru");
  setInterval(tick, 1000);
  setInterval(() => { if (tab === "jadwal" || Object.values(S.jadwal || {}).some((x) => x.pending)) jdSync(false); }, 30000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { wakeLock = null; tick(); Sync.schedule(500); } });
  window.addEventListener("online", renderHeader); window.addEventListener("offline", renderHeader);
  Sync.schedule(1500);
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => {
      reg.update().catch(() => {});
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
    }).catch(() => {});
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (reloaded || document.activeElement.matches("input,textarea,select")) return;
      reloaded = true; Store.flush().then(() => location.reload());
    });
  }
})();

/* Template formulir: semua pilihan dan isian lapangan diatur host (di proyek) atau di HP (mode lokal).
   DEFAULT_TEMPLATE = template awal sesuai panduan sampling; host bisa mengubah lalu mengembalikannya. */
"use strict";
const DEFAULT_TEMPLATE = {
  versi: 1,
  kartu: { fieldBlank: true, airHujan: true, curahHujan: true, video: true, kondisi: true, insiden: true, foto: true },
  airHujanLokasi: "LLR",
  interval: [{ kode: "T05", fields: null }, { kode: "T10", fields: null }, { kode: "T15", fields: null }, { kode: "T20", fields: null }],
  intervalFT: ["T30", "T40", "T55", "T70"],
  ftTambah: 30,
  fieldInterval: [
    { id: "ph", label: "pH", tipe: "angka", kolom: "pH" },
    { id: "ec", label: "EC (µS/cm)", tipe: "angka", kolom: "EC_uS_cm" },
    { id: "turb", label: "Turbidity (NTU)", tipe: "angka", kolom: "turbidity_NTU" },
    { id: "V", label: "V (L)", tipe: "angka", kolom: "V_L" },
    { id: "t", label: "t (detik)", tipe: "angka", kolom: "t_detik", stopwatch: true },
    { id: "catatan", label: "Catatan", tipe: "teks", kolom: "catatan" },
  ],
  debit: true,
  botol: ["MP", "TSS"],
  kondisi: [
    { id: "aliran", label: "Kondisi aliran", tipe: "pilihan", kolom: "kondisi_aliran", opsi: ["Normal", "Ada genangan", "Ada air dari sumber lain", "Aliran berubah"] },
    { id: "traffic", label: "Kondisi traffic", tipe: "pilihan", kolom: "kondisi_traffic", opsi: ["Lancar", "Padat", "Macet"] },
    { id: "catchment", label: "Verifikasi catchment", tipe: "pilihan", kolom: "verifikasi_catchment", opsi: ["VALID", "REVISI", "TIDAK LAYAK"] },
    { id: "kondLok", label: "Kondisi permukaan", tipe: "multi", kolom: "kondisi_permukaan", opsi: ["Debu/pasir", "Sampah", "Baru disapu", "Konstruksi", "Kendaraan parkir", "Daun/vegetasi"] },
    { id: "catatan", label: "Catatan lokasi", tipe: "teks", kolom: "catatan" },
  ],
  insiden: ["Botol jatuh", "Botol pecah/bocor", "Botol terbuka lama", "Label lepas/luntur", "Botol cadangan dipakai", "Ganti sarung tangan", "Volume kurang", "Lainnya"],
  foto: ["Lokasi sebelum", "Lokasi saat", "Lokasi sesudah", "Arah aliran/catchment", "Botol & label", "Log sheet", "Insiden", "Lainnya"],
  alatFB: ["Scoop stainless", "Corong stainless", "Gayung", "Lainnya"],
  kendaraan: [{ k: "MC", nama: "Motor", c: 0 }, { k: "LV", nama: "Mobil", c: 1 }, { k: "HV", nama: "Bus/truk", c: 2 }, { k: "O", nama: "Lainnya", c: 3 }],
};
const KARTU_NAMA = { fieldBlank: "Field blank", airHujan: "Air hujan", curahHujan: "Hitung curah hujan", video: "Video traffic", kondisi: "Kondisi lokasi", insiden: "Insiden", foto: "Foto" };
const clone = (o) => JSON.parse(JSON.stringify(o));
const slug = (s) => String(s || "").normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s-]+/g, "_").replace(/^(\d)/, "_$1").slice(0, 30) || "isian";

const KEND_MAX = 8;
function kendCode(nama, used) { let c = String(nama || "").normalize("NFKD").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12) || "K"; if (/^\d/.test(c)) c = "K" + c; let x = c, i = 2; while (used.includes(x)) x = c + i++; return x; }
function normKend(list) {
  const def = clone(DEFAULT_TEMPLATE.kendaraan);
  if (!Array.isArray(list) || !list.length) return def;
  const out = [], usedC = [];
  list.forEach((x) => {
    const d = typeof x === "string" ? def.find((y) => y.k === x) || { k: x, nama: x } : x;
    if (!d || !d.nama || out.length >= KEND_MAX || out.some((y) => y.k === d.k)) return;
    out.push({ k: String(d.k), nama: String(d.nama), c: Number.isInteger(d.c) && d.c >= 0 && d.c < KEND_MAX ? d.c : -1 });
  });
  out.forEach((x) => { if (x.c < 0 || usedC.includes(x.c)) { x.c = [...Array(KEND_MAX).keys()].find((n) => !usedC.includes(n) && !out.some((y) => y !== x && y.c === n)); } usedC.push(x.c); });
  return out.length ? out : def;
}
function normTpl(t) {
  const d = clone(DEFAULT_TEMPLATE);
  if (!t || typeof t !== "object") return d;
  const o = Object.assign(d, clone(t));
  o.kartu = Object.assign(clone(DEFAULT_TEMPLATE.kartu), (t && t.kartu) || {});
  ["interval", "intervalFT", "fieldInterval", "botol", "kondisi", "insiden", "foto", "alatFB"].forEach((k) => { if (!Array.isArray(o[k])) o[k] = clone(DEFAULT_TEMPLATE[k]); });
  if (!o.interval.length) o.interval = clone(DEFAULT_TEMPLATE.interval);
  o.kendaraan = normKend(o.kendaraan);
  return o;
}
let _tplCache = null, _tplSrc = null;
function tpl() {
  const p = S.settings.project;
  let src = p ? p.template : S.settings.template;
  if (p && !p.template && p.tampil_video === false) src = { kartu: { video: false } };
  if (src !== _tplSrc || !_tplCache) { _tplSrc = src; _tplCache = normTpl(src); }
  return _tplCache;
}
function fieldsFor(code) {
  const t = tpl(), iv = t.interval.find((x) => x.kode === code);
  const ids = iv && Array.isArray(iv.fields) ? iv.fields : null;
  return ids ? t.fieldInterval.filter((f) => ids.includes(f.id)) : t.fieldInterval;
}
function hasDebit(code) { const ids = fieldsFor(code).map((f) => f.id); return tpl().debit && ids.includes("V") && ids.includes("t"); }
function collectorLok() { const l = tpl().airHujanLokasi; return lokList().includes(l) ? l : lokList()[0]; }

/* ---------- Editor template (host / mode lokal) ---------- */
let tplEdit = null;
function tplWork() { if (!tplEdit) tplEdit = clone(tpl()); return tplEdit; }
function tplGet(path) { let o = tplEdit || tpl(); for (const p of path.split(".")) o = o == null ? o : o[/^\d+$/.test(p) ? +p : p]; return o; }
/* Daftar pilihan bergaya "Anggota tim": chip dengan ✕ + kotak isi + Tambah (bisa banyak sekaligus dipisah koma). */
function chipList(path, arr, ph) {
  const a = arr || [];
  return `<div class="chipedit">${a.length ? `<div class="chips">${a.map((x, i) => `<button data-act="tpl-chip-del" data-path="${path}" data-i="${i}" title="Hapus">${esc(x)} ✕</button>`).join("")}</div>` : ``}
    <div class="btnrow"><input placeholder="${esc(ph || "Tambah (pisahkan koma)")}" aria-label="Tambah pilihan" style="flex:3"><button data-act="tpl-chip-add" data-path="${path}">Tambah</button></div></div>`;
}
function renderTemplateCard() {
  if (!canEditLists()) return `<div class="card"><h2>Template</h2><p class="muted">Diatur host.</p></div>`;
  const t = tplEdit || tpl(), dirty = !!tplEdit;
  const fieldChips = (iv, i) => `<div class="chips" style="margin:4px 0 0">${t.fieldInterval.map((f) => { const on = !Array.isArray(iv.fields) || iv.fields.includes(f.id); return `<button class="${on ? "on" : ""}" data-act="tpl-ivf" data-i="${i}" data-f="${esc(f.id)}">${esc(f.label)}</button>`; }).join("")}</div>`;
  const fieldRow = (f, i, list) => `<div class="iv">
      <div class="grid"><div><label>Label</label><input data-tpl="${list}.${i}.label" value="${esc(f.label)}"></div>
      <div><label>Tipe</label><select data-tpl="${list}.${i}.tipe">${(list === "kondisi" ? ["pilihan", "multi", "teks", "angka"] : ["angka", "teks", "pilihan"]).map((x) => `<option ${x === f.tipe ? "selected" : ""}>${x}</option>`).join("")}</select></div></div>
      ${f.tipe === "pilihan" || f.tipe === "multi" ? `<label style="margin-top:6px">Pilihan</label>${chipList(`${list}.${i}.opsi`, f.opsi)}` : ""}
      ${list === "fieldInterval" && f.tipe === "angka" ? `<label class="chk"><input type="checkbox" data-tpl="${list}.${i}.stopwatch" ${f.stopwatch ? "checked" : ""}>Stopwatch</label>` : ""}
      <div class="btnrow" style="margin-top:6px"><button class="sm" data-act="tpl-move" data-list="${list}" data-i="${i}" data-d="-1">Naik</button><button class="sm" data-act="tpl-move" data-list="${list}" data-i="${i}" data-d="1">Turun</button><button class="sm bad" data-act="tpl-del" data-list="${list}" data-i="${i}">Hapus</button></div></div>`;
  return `<div class="card"><h2>Template</h2>
    
    <h3>Kartu</h3>
    <div class="grid">${Object.keys(KARTU_NAMA).map((k) => `<label class="chk"><input type="checkbox" data-tpl="kartu.${k}" ${t.kartu[k] ? "checked" : ""}>${KARTU_NAMA[k]}</label>`).join("")}</div>
    <label style="margin-top:6px">Lokasi penampung hujan</label><select data-tpl="airHujanLokasi">${opts(lokList(), t.airHujanLokasi, false)}</select>
    <h3>Interval</h3>
    ${t.interval.map((iv, i) => `<div class="iv"><div class="btnrow"><input data-tpl="interval.${i}.kode" value="${esc(iv.kode)}" aria-label="Kode interval" style="flex:2"><button class="sm bad" data-act="tpl-del" data-list="interval" data-i="${i}">Hapus</button></div>${fieldChips(iv, i)}</div>`).join("")}
    <div class="btnrow"><input id="tplNewIv" placeholder="mis. T25" aria-label="Kode interval baru" style="flex:2"><button data-act="tpl-add-iv">Tambah</button></div>
    <label style="margin-top:8px">Interval full-time</label>${chipList("intervalFT", t.intervalFT, "mis. T30, T40")}
    <label>Tambahan full-time (menit)</label><input inputmode="numeric" data-tpl="ftTambah" value="${esc(t.ftTambah)}">
    <h3>Isian per interval</h3>
    ${t.fieldInterval.map((f, i) => fieldRow(f, i, "fieldInterval")).join("")}
    <div class="btnrow"><input id="tplNewF" placeholder="Isian baru" aria-label="Nama isian baru" style="flex:2"><button data-act="tpl-add-f" data-list="fieldInterval">Tambah</button></div>
    <label class="chk" style="margin-top:6px"><input type="checkbox" data-tpl="debit" ${t.debit ? "checked" : ""}>Debit Q = V/t</label>
    <label style="margin-top:6px">Botol</label>${chipList("botol", t.botol, "mis. COD")}
    <h3>Kondisi lokasi</h3>
    ${t.kondisi.map((f, i) => fieldRow(f, i, "kondisi")).join("")}
    <div class="btnrow"><input id="tplNewK" placeholder="Kondisi baru" aria-label="Nama kondisi baru" style="flex:2"><button data-act="tpl-add-f" data-list="kondisi">Tambah</button></div>
    <h3>Counting</h3>
    <label>Kategori yang dihitung</label>
    <div class="chipedit"><div class="chips">${t.kendaraan.map((x, i) => `<button data-act="tpl-kend-del" data-i="${i}" title="Hapus"><i class="sw c${x.c}"></i>${esc(x.nama)} ✕</button>`).join("")}</div>
      ${t.kendaraan.length < KEND_MAX ? `<div class="btnrow"><input placeholder="mis. Angkot, Sepeda (pisahkan koma)" aria-label="Kategori baru" style="flex:3"><button data-act="tpl-kend-add">Tambah</button></div>` : `<p class="muted" style="margin:0">Maksimal ${KEND_MAX} kategori.</p>`}</div>
    <p class="muted" style="margin:4px 0 0">Tiap anggota bisa memilih sendiri kategori mana yang ia hitung di HP-nya.</p>
    <h3>Pilihan</h3>
    <label>Insiden</label>${chipList("insiden", t.insiden)}
    <label style="margin-top:8px">Foto</label>${chipList("foto", t.foto)}
    <label style="margin-top:8px">Alat field blank</label>${chipList("alatFB", t.alatFB)}
    <div class="btnrow" style="margin-top:10px">${dirty ? `<button class="pri" data-act="tpl-save">Simpan</button><button data-act="tpl-cancel">Batal</button>` : ""}<button data-act="tpl-reset">Template awal</button></div></div>`;
}
function tplSet(path, value) {
  const t = tplWork(), parts = path.split(".");
  let o = t; for (let i = 0; i < parts.length - 1; i++) o = o[/^\d+$/.test(parts[i]) ? +parts[i] : parts[i]];
  o[parts[parts.length - 1]] = value;
}
function tplChange(el) {
  if (el.dataset.tplLines) { tplSet(el.dataset.tplLines, el.value.split("\n").map((x) => x.trim()).filter(Boolean)); return true; }
  if (el.dataset.tpl) {
    const v = el.type === "checkbox" ? el.checked : el.dataset.tpl === "ftTambah" ? Math.max(5, parseInt(el.value, 10) || 30) : el.value.trim();
    tplSet(el.dataset.tpl, v); return el.tagName === "SELECT" || el.type === "checkbox";
  }
  return false;
}
function tplValidate(t) {
  const codes = t.interval.map((x) => String(x.kode).toUpperCase().trim());
  if (codes.some((c) => !/^T\d{1,4}$/.test(c))) return "Kode interval harus T + angka menit (mis. T05)";
  if (new Set(codes).size !== codes.length) return "Kode interval tidak boleh dobel";
  t.interval.forEach((x, i) => (x.kode = codes[i]));
  t.intervalFT = t.intervalFT.map((c) => c.toUpperCase()).filter((c) => /^T\d{1,4}$/.test(c));
  t.botol = t.botol.map((b) => b.toUpperCase().replace(/[^A-Z0-9]/g, "")).filter(Boolean);
  for (const list of ["fieldInterval", "kondisi"]) {
    const seen = new Set();
    for (const f of t[list]) {
      if (!f.label) return "Label isian tidak boleh kosong";
      if (!f.id) f.id = slug(f.label).toLowerCase();
      while (seen.has(f.id)) f.id += "_2";
      seen.add(f.id);
      if (!f.kolom) f.kolom = slug(f.label);
      if ((f.tipe === "pilihan" || f.tipe === "multi") && !(f.opsi && f.opsi.length)) return `Isian "${f.label}" butuh daftar pilihan`;
    }
  }
  return "";
}
async function tplAction(act, el) {
  switch (act) {
    case "tpl-kend-add": {
      const inp = el.closest(".chipedit").querySelector("input"), t = tplWork();
      const names = (inp.value || "").split(",").map((x) => x.trim()).filter(Boolean);
      if (!names.length) { toast("Isi dulu nama kategorinya"); return true; }
      for (const nama of names) {
        if (t.kendaraan.length >= KEND_MAX) { toast(`Maksimal ${KEND_MAX} kategori`); break; }
        if (t.kendaraan.some((x) => x.nama.toLowerCase() === nama.toLowerCase())) continue;
        const usedC = t.kendaraan.map((x) => x.c);
        t.kendaraan.push({ k: kendCode(nama, t.kendaraan.map((x) => x.k)), nama, c: [...Array(KEND_MAX).keys()].find((n) => !usedC.includes(n)) });
      }
      render(); return true;
    }
    case "tpl-kend-del": {
      const t = tplWork();
      if (t.kendaraan.length === 1) { toast("Minimal satu kategori"); return true; }
      t.kendaraan.splice(+el.dataset.i, 1); render(); return true;
    }
    case "tpl-ivf": {
      const t = tplWork(), iv = t.interval[+el.dataset.i], f = el.dataset.f;
      let ids = Array.isArray(iv.fields) ? iv.fields.slice() : t.fieldInterval.map((x) => x.id);
      ids = ids.includes(f) ? ids.filter((x) => x !== f) : [...ids, f];
      iv.fields = ids.length === t.fieldInterval.length ? null : ids; render(); return true;
    }
    case "tpl-add-iv": { const c = ($("#tplNewIv").value || "").trim().toUpperCase(); if (!/^T\d{1,4}$/.test(c)) { toast("Format kode: T + menit, mis. T25"); return true; } tplWork().interval.push({ kode: c, fields: null }); tplWork().interval.sort((a, b) => minOf(a.kode) - minOf(b.kode)); render(); return true; }
    case "tpl-add-f": {
      const list = el.dataset.list, inp = $(list === "kondisi" ? "#tplNewK" : "#tplNewF"), label = (inp.value || "").trim();
      if (!label) { toast("Isi nama dulu"); return true; }
      const t = tplWork(); let id = slug(label).toLowerCase(); while (t[list].some((f) => f.id === id)) id += "_2";
      t[list].push({ id, label, tipe: list === "kondisi" ? "pilihan" : "angka", kolom: slug(label), opsi: list === "kondisi" ? ["Ya", "Tidak"] : undefined });
      render(); return true;
    }
    case "tpl-del": { const t = tplWork(), list = el.dataset.list; if (list === "interval" && t.interval.length <= 1) { toast("Minimal satu interval"); return true; } t[list].splice(+el.dataset.i, 1); render(); return true; }
    case "tpl-move": { const t = tplWork()[el.dataset.list], i = +el.dataset.i, j = i + +el.dataset.d; if (j >= 0 && j < t.length) [t[i], t[j]] = [t[j], t[i]]; render(); return true; }
    case "tpl-chip-add": {
      const path = el.dataset.path, inp = el.closest(".chipedit").querySelector("input");
      let items = (inp.value || "").split(",").map((x) => x.trim()).filter(Boolean);
      if (!items.length) { toast("Isi dulu"); return true; }
      if (path === "botol") items = items.map((x) => x.toUpperCase().replace(/[^A-Z0-9]/g, "")).filter(Boolean);
      if (path === "intervalFT") { items = items.map((x) => x.toUpperCase()); if (items.some((x) => !/^T\d{1,4}$/.test(x))) { toast("Format: T + menit, mis. T30"); return true; } }
      tplWork(); const cur = tplGet(path) || [];
      tplSet(path, [...cur, ...items.filter((x) => !cur.includes(x))]);
      if (path === "intervalFT") tplSet(path, tplGet(path).sort((a, b) => minOf(a) - minOf(b)));
      render(); return true;
    }
    case "tpl-chip-del": { tplWork(); const path = el.dataset.path, cur = (tplGet(path) || []).slice(); cur.splice(+el.dataset.i, 1); tplSet(path, cur); render(); return true; }
    case "tpl-cancel": tplEdit = null; render(); return true;
    case "tpl-reset": if (confirm("Kembalikan semua isian ke template awal?")) { tplEdit = clone(DEFAULT_TEMPLATE); render(); } return true;
    case "tpl-save": {
      const t = tplWork(), err = tplValidate(t);
      if (err) { toast(err); return true; }
      el.disabled = true;
      try {
        if (S.settings.project) await Sync.updateConfig({ template: t }); else S.settings.template = t;
        tplEdit = null; _tplCache = null; save(); render(); toast("Template tersimpan");
      } catch (x) { toast(x.message); el.disabled = false; }
      return true;
    }
  }
  return false;
}
/* Enter di kotak isi = Tambah (daftar pilihan & anggota tim) */
document.addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  const box = e.target.closest && e.target.closest(".chipedit");
  if (box) { e.preventDefault(); box.querySelector('[data-act="tpl-chip-add"]').click(); return; }
  if (e.target.id === "newName") { e.preventDefault(); const b = document.querySelector('[data-act="add-name"]'); if (b) b.click(); }
});

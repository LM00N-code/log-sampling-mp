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
};
const KARTU_NAMA = { fieldBlank: "Field blank", airHujan: "Air hujan", curahHujan: "Hitung curah hujan", video: "Video traffic", kondisi: "Kondisi lokasi", insiden: "Insiden", foto: "Foto" };
const clone = (o) => JSON.parse(JSON.stringify(o));
const slug = (s) => String(s || "").normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s-]+/g, "_").replace(/^(\d)/, "_$1").slice(0, 30) || "isian";

function normTpl(t) {
  const d = clone(DEFAULT_TEMPLATE);
  if (!t || typeof t !== "object") return d;
  const o = Object.assign(d, clone(t));
  o.kartu = Object.assign(clone(DEFAULT_TEMPLATE.kartu), (t && t.kartu) || {});
  ["interval", "intervalFT", "fieldInterval", "botol", "kondisi", "insiden", "foto", "alatFB"].forEach((k) => { if (!Array.isArray(o[k])) o[k] = clone(DEFAULT_TEMPLATE[k]); });
  if (!o.interval.length) o.interval = clone(DEFAULT_TEMPLATE.interval);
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
  return `<div class="chipedit">${a.length ? `<div class="chips">${a.map((x, i) => `<button data-act="tpl-chip-del" data-path="${path}" data-i="${i}" title="Hapus">${esc(x)} ✕</button>`).join("")}</div>` : `<p class="muted">Belum ada.</p>`}
    <div class="btnrow"><input placeholder="${esc(ph || "Tambah pilihan (pisahkan koma untuk banyak)")}" style="flex:3"><button data-act="tpl-chip-add" data-path="${path}">Tambah</button></div></div>`;
}
function renderTemplateCard() {
  if (!canEditLists()) return `<div class="card"><h2>Template formulir</h2><p class="muted">Isian dan pilihan formulir diatur host proyek.</p></div>`;
  const t = tplEdit || tpl(), dirty = !!tplEdit;
  const fieldChips = (iv, i) => `<div class="chips" style="margin:4px 0 0">${t.fieldInterval.map((f) => { const on = !Array.isArray(iv.fields) || iv.fields.includes(f.id); return `<button class="${on ? "on" : ""}" data-act="tpl-ivf" data-i="${i}" data-f="${esc(f.id)}">${esc(f.label)}</button>`; }).join("")}</div>`;
  const fieldRow = (f, i, list) => `<div class="iv">
      <div class="grid"><div><label>Label</label><input data-tpl="${list}.${i}.label" value="${esc(f.label)}"></div>
      <div><label>Tipe</label><select data-tpl="${list}.${i}.tipe">${(list === "kondisi" ? ["pilihan", "multi", "teks", "angka"] : ["angka", "teks", "pilihan"]).map((x) => `<option ${x === f.tipe ? "selected" : ""}>${x}</option>`).join("")}</select></div></div>
      ${f.tipe === "pilihan" || f.tipe === "multi" ? `<label style="margin-top:6px">Pilihan</label>${chipList(`${list}.${i}.opsi`, f.opsi)}` : ""}
      ${list === "fieldInterval" && f.tipe === "angka" ? `<label class="chk"><input type="checkbox" data-tpl="${list}.${i}.stopwatch" ${f.stopwatch ? "checked" : ""}>Tombol stopwatch</label>` : ""}
      <div class="btnrow" style="margin-top:6px"><button class="sm" data-act="tpl-move" data-list="${list}" data-i="${i}" data-d="-1">↑</button><button class="sm" data-act="tpl-move" data-list="${list}" data-i="${i}" data-d="1">↓</button><button class="sm bad" data-act="tpl-del" data-list="${list}" data-i="${i}">Hapus</button></div></div>`;
  return `<div class="card"><h2>Template formulir</h2>
    <p class="muted">${S.settings.project ? "Diterapkan ke semua anggota proyek setelah disimpan." : "Berlaku di HP ini (mode lokal)."} Data lama tidak terhapus bila isian diubah.</p>
    <h3>Kartu yang ditampilkan</h3>
    <div class="grid">${Object.keys(KARTU_NAMA).map((k) => `<label class="chk"><input type="checkbox" data-tpl="kartu.${k}" ${t.kartu[k] ? "checked" : ""}>${KARTU_NAMA[k]}</label>`).join("")}</div>
    <label style="margin-top:6px">Lokasi penampung air hujan</label><select data-tpl="airHujanLokasi">${opts(lokList(), t.airHujanLokasi, false)}</select>
    <h3>Interval sampel</h3><p class="muted">Kode T + menit sejak runoff (mis. T05). Ketuk isian untuk memilih data yang dicatat di interval itu.</p>
    ${t.interval.map((iv, i) => `<div class="iv"><div class="btnrow"><input data-tpl="interval.${i}.kode" value="${esc(iv.kode)}" style="flex:2"><button class="sm bad" data-act="tpl-del" data-list="interval" data-i="${i}">Hapus</button></div>${fieldChips(iv, i)}</div>`).join("")}
    <div class="btnrow"><input id="tplNewIv" placeholder="mis. T25" style="flex:2"><button data-act="tpl-add-iv">+ Interval</button></div>
    <label style="margin-top:8px">Interval lanjutan full-time</label>${chipList("intervalFT", t.intervalFT, "mis. T30, T40")}
    <label>Tambahan tiap tombol "+ interval" full-time (menit)</label><input inputmode="numeric" data-tpl="ftTambah" value="${esc(t.ftTambah)}">
    <h3>Data per interval</h3>
    ${t.fieldInterval.map((f, i) => fieldRow(f, i, "fieldInterval")).join("")}
    <div class="btnrow"><input id="tplNewF" placeholder="Nama isian baru" style="flex:2"><button data-act="tpl-add-f" data-list="fieldInterval">+ Isian</button></div>
    <label class="chk" style="margin-top:6px"><input type="checkbox" data-tpl="debit" ${t.debit ? "checked" : ""}>Hitung debit Q = V/t (butuh isian V dan t)</label>
    <label style="margin-top:6px">Botol per interval</label>${chipList("botol", t.botol, "mis. COD")}
    <h3>Kondisi lokasi</h3>
    ${t.kondisi.map((f, i) => fieldRow(f, i, "kondisi")).join("")}
    <div class="btnrow"><input id="tplNewK" placeholder="Nama kondisi baru" style="flex:2"><button data-act="tpl-add-f" data-list="kondisi">+ Kondisi</button></div>
    <h3>Pilihan lain</h3>
    <label>Jenis insiden</label>${chipList("insiden", t.insiden)}
    <label style="margin-top:8px">Jenis foto</label>${chipList("foto", t.foto)}
    <label style="margin-top:8px">Alat field blank</label>${chipList("alatFB", t.alatFB)}
    <div class="btnrow" style="margin-top:10px">${dirty ? `<button class="pri" data-act="tpl-save">Simpan template</button><button data-act="tpl-cancel">Batal</button>` : ""}<button data-act="tpl-reset">Kembalikan ke template awal</button></div></div>`;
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

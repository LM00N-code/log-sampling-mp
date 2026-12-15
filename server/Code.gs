/**
 * Server Lapangan (v0.3) — satu server untuk banyak proyek.
 *
 * - Proyek dibuat host dengan menempel link folder Google Drive (akun server harus bisa menulis ke folder itu).
 * - Akses: ID proyek + PIN. PIN host = pengaturan proyek; PIN tim = isi data.
 * - Data -> spreadsheet proyek (upsert per kunci). Foto -> folder Foto. Video (opsional, diizinkan host) ->
 *   upload langsung dari browser ke Drive (resumable, sesi dibuat di sini dengan header Origin).
 *
 * Script Properties: CONFIG_ID (dibuat setup), MAX_PROJECTS (opsional, default 30).
 */

var VERSION = 9;
var CONFIG_HEADER = ['id', 'nama', 'folder_id', 'spreadsheet_id', 'foto_folder_id', 'video_folder_id', 'salt', 'pin_tim_hash', 'pin_host_hash',
  'izin_foto', 'izin_video', 'video_max_mb', 'link_video_luar', 'aktif', 'dibuat', 'perangkat_pembuat', 'catatan', 'lokasi_json', 'tim_json', 'opsi_json', 'template_json', 'events_json', 'hapus_json'];
var LOK_RE = /^[A-Z0-9]{1,8}$/;
var META = ['kunci', 'diperbarui_lokal', 'diterima_server', 'perangkat', 'dihapus'];
var ID_RE = /^[A-Z0-9][A-Z0-9-]{2,23}$/;
var TABLE_RE = /^[a-z0-9_]{1,40}$/;
var MAX_PHOTO_BYTES = 8 * 1024 * 1024;
var PHOTO_MIME = /^image\/(jpeg|png|webp|heic|heif)$/;
var VIDEO_MIME = /^video\//;
var FAIL_MAX = 5, FAIL_BLOCK_SEC = 15 * 60;
var MAX_BATCH = 50;
var ORIGINS = /^(https:\/\/[a-z0-9-]+\.github\.io|https?:\/\/localhost(:\d+)?)$/i;

/* ================= Setup ================= */
function setup() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('CONFIG_ID')) {
    var ss = SpreadsheetApp.create('Server Lapangan - Konfigurasi');
    var sh = ss.getSheets()[0];
    sh.setName('PROYEK'); sh.appendRow(CONFIG_HEADER); sh.setFrozenRows(1);
    p.setProperty('CONFIG_ID', ss.getId());
  }
  if (!p.getProperty('MAX_PROJECTS')) p.setProperty('MAX_PROJECTS', '30');
  UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/about?fields=user', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
  Logger.log('Konfigurasi: https://docs.google.com/spreadsheets/d/' + p.getProperty('CONFIG_ID'));
  Logger.log('Email server (untuk dibagikan folder): ' + Session.getEffectiveUser().getEmail());
}

/* ================= HTTP ================= */
function doGet() { return json_({ ok: true, service: 'server-lapangan', version: VERSION }); }

function doPost(e) {
  var t0 = Date.now(), req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'BAD_JSON' }); }
  try {
    var out;
    switch (req.action) {
      case 'ping': out = { ok: true, version: VERSION }; break;
      case 'createProject': out = createProject_(req); break;
      default:
        var a = auth_(req);
        if (!a.ok) { out = a; break; }
        switch (req.action) {
          case 'auth': out = { ok: true, role: a.role, project: publicProject_(a.p, a.role) }; break;
          case 'updateConfig': out = a.role === 'host' ? updateConfig_(a.p, req.changes || {}) : { ok: false, error: 'HOST_ONLY' }; break;
          case 'sync': out = sync_(a.p, req); break;
          case 'photo': out = a.p.izin_foto === 'ya' ? photo_(a.p, req) : { ok: false, error: 'PHOTO_DISABLED' }; break;
          case 'initVideo': out = a.p.izin_video === 'ya' ? initVideo_(a.p, req) : { ok: false, error: 'VIDEO_DISABLED' }; break;
          case 'finalizeVideo': out = finalizeVideo_(a.p, req); break;
          case 'deleteEvents': out = a.role === 'host' ? deleteEvents_(a.p, req) : { ok: false, error: 'HOST_ONLY' }; break;
          case 'deleteProject': out = a.role === 'host' ? deleteProject_(a.p, req) : { ok: false, error: 'HOST_ONLY' }; break;
          case 'jadwal': out = jadwal_(a.p, req); break;
          case 'dashboard': out = a.role === 'host' ? dashboard_(a.p) : { ok: false, error: 'HOST_ONLY' }; break;
          default: out = { ok: false, error: 'UNKNOWN_ACTION' };
        }
    }
    out.action = req.action; out.serverMs = Date.now() - t0;
    return json_(out);
  } catch (err) {
    return json_({ ok: false, error: 'SERVER_ERROR', message: String(err && err.message || err) });
  }
}

/* ================= Proyek ================= */
function createProject_(req) {
  var dev = device_(req); if (!dev) return { ok: false, error: 'NO_DEVICE' };
  var cache = CacheService.getScriptCache(), ck = 'create_' + dev, n = Number(cache.get(ck) || 0);
  if (n >= 5) return { ok: false, error: 'TOO_MANY_CREATES' };
  cache.put(ck, String(n + 1), 3600);

  var id = String(req.projectId || '').trim().toUpperCase();
  var nama = String(req.nama || '').trim().slice(0, 80);
  if (!ID_RE.test(id)) return { ok: false, error: 'BAD_ID' };
  if (!nama) return { ok: false, error: 'NO_NAME' };
  if (!validPin_(req.pinTim) || !validPin_(req.pinHost)) return { ok: false, error: 'BAD_PIN_FORMAT' };
  if (String(req.pinTim) === String(req.pinHost)) return { ok: false, error: 'SAME_PIN' };
  var fid = folderId_(req.folderUrl);
  if (!fid) return { ok: false, error: 'BAD_FOLDER_LINK' };

  var lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    var sh = configSheet_(), rows = readProjects_(sh);
    if (rows.some(function (r) { return r.id === id; })) return { ok: false, error: 'ID_TAKEN' };
    var max = Number(PropertiesService.getScriptProperties().getProperty('MAX_PROJECTS') || 30);
    if (rows.filter(function (r) { return r.aktif !== 'dihapus'; }).length >= max) return { ok: false, error: 'SERVER_FULL' };

    var folder, ss;
    try {
      folder = DriveApp.getFolderById(fid);
      folder.getName();
      ss = SpreadsheetApp.create('Data ' + nama + ' (' + id + ')');
      DriveApp.getFileById(ss.getId()).moveTo(folder);
    } catch (err) {
      if (ss) try { DriveApp.getFileById(ss.getId()).setTrashed(true); } catch (e2) {}
      return { ok: false, error: 'NO_FOLDER_ACCESS', serverEmail: Session.getEffectiveUser().getEmail() };
    }
    var foto = folder.createFolder('Foto'), video = folder.createFolder('Video');
    var first = ss.getSheets()[0]; first.setName('INFO');
    first.getRange(1, 1, 4, 2).setValues([['Proyek', nama], ['ID', id], ['Dibuat', new Date()], ['Catatan', 'Sheet data dibuat otomatis oleh Server Lapangan. Jangan ubah kolom "kunci".']]);
    var salt = Utilities.getUuid();
    var p = { id: id, nama: nama, folder_id: fid, spreadsheet_id: ss.getId(), foto_folder_id: foto.getId(), video_folder_id: video.getId(), salt: salt,
      pin_tim_hash: hash_(salt, req.pinTim), pin_host_hash: hash_(salt, req.pinHost), izin_foto: 'ya', izin_video: 'tidak', video_max_mb: 1024,
      link_video_luar: '', aktif: 'ya', dibuat: new Date(), perangkat_pembuat: dev, catatan: '', lokasi_json: '', tim_json: '', opsi_json: '', template_json: '' };
    sh.appendRow(CONFIG_HEADER.map(function (h) { return p[h]; }));
    return { ok: true, role: 'host', project: publicProject_(p, 'host') };
  } finally { lock.releaseLock(); }
}

function auth_(req) {
  var dev = device_(req); if (!dev) return { ok: false, error: 'NO_DEVICE' };
  var id = String(req.projectId || '').trim().toUpperCase();
  var cache = CacheService.getScriptCache(), key = 'fail_' + dev + '_' + id, fails = Number(cache.get(key) || 0);
  if (fails >= FAIL_MAX) return { ok: false, error: 'LOCKED' };
  var p = ID_RE.test(id) ? readProjects_(configSheet_()).filter(function (r) { return r.id === id; })[0] : null;
  if (p && p.aktif === 'dihapus') return { ok: false, error: 'PROJECT_DELETED' };
  var pin = String(req.pin || ''), role = null;
  if (p && p.aktif === 'ya') {
    if (hash_(p.salt, pin) === p.pin_host_hash) role = 'host';
    else if (hash_(p.salt, pin) === p.pin_tim_hash) role = 'tim';
  }
  if (!role) { cache.put(key, String(fails + 1), FAIL_BLOCK_SEC); return { ok: false, error: 'BAD_LOGIN', remaining: FAIL_MAX - fails - 1 }; }
  cache.remove(key);
  return { ok: true, role: role, p: p };
}

function updateConfig_(p, c) {
  var lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    var sh = configSheet_(), rows = readProjects_(sh), cur = rows.filter(function (r) { return r.id === p.id; })[0];
    if (!cur) return { ok: false, error: 'NOT_FOUND' };
    if ('izin_foto' in c) cur.izin_foto = c.izin_foto ? 'ya' : 'tidak';
    if ('izin_video' in c) cur.izin_video = c.izin_video ? 'ya' : 'tidak';
    if ('video_max_mb' in c) { var mb = Number(c.video_max_mb); if (!(mb >= 50 && mb <= 4096)) return { ok: false, error: 'BAD_MAX' }; cur.video_max_mb = mb; }
    if ('link_video_luar' in c) { var l = String(c.link_video_luar || '').trim(); if (l && !/^https:\/\//.test(l)) return { ok: false, error: 'BAD_LINK' }; cur.link_video_luar = l.slice(0, 500); }
    if ('nama' in c && String(c.nama).trim()) cur.nama = String(c.nama).trim().slice(0, 80);
    if ('lokasi' in c) {
      var L = c.lokasi, seen = {};
      if (!Array.isArray(L) || L.length < 1 || L.length > 12) return { ok: false, error: 'BAD_LOKASI' };
      L = L.map(function (x) { return { kode: String(x.kode || '').trim().toUpperCase(), titik: String(x.titik || '').trim().slice(0, 60), kontrol: !!x.kontrol }; });
      for (var i = 0; i < L.length; i++) { if (!LOK_RE.test(L[i].kode) || seen[L[i].kode]) return { ok: false, error: 'BAD_LOKASI' }; seen[L[i].kode] = 1; }
      cur.lokasi_json = JSON.stringify(L);
    }
    if ('tampil_video' in c) { var o = parse_(cur.opsi_json) || {}; o.tampil_video = !!c.tampil_video; cur.opsi_json = JSON.stringify(o); }
    if ('template' in c) {
      if (c.template === null) cur.template_json = '';
      else { var tj = JSON.stringify(c.template); if (typeof c.template !== 'object' || Array.isArray(c.template) || tj.length > 40000) return { ok: false, error: 'BAD_TEMPLATE' }; cur.template_json = tj; }
    }
    if ('events' in c) {
      var E = c.events;
      if (!Array.isArray(E) || E.length > 100) return { ok: false, error: 'BAD_EVENTS' };
      E = E.map(function (x) { var o = { code: String(x.code || '').trim().toUpperCase(), jenis: String(x.jenis || 'Reguler').slice(0, 20), tanggal: String(x.tanggal || '').slice(0, 20) }; var id = String(x.id || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 40); if (id) o.id = id; return o; });
      for (var j = 0; j < E.length; j++) if (!/^E\d{2,3}$/.test(E[j].code)) return { ok: false, error: 'BAD_EVENTS' };
      cur.events_json = JSON.stringify(E);
      var live = {}; E.forEach(function (x) { live[x.code] = 1; });
      cur.hapus_json = JSON.stringify((parse_(cur.hapus_json) || []).filter(function (c) { return !live[c]; }));
    }
    if ('tim' in c) {
      var T = Array.isArray(c.tim) ? c.tim.map(function (x) { return String(x || '').trim().slice(0, 40); }).filter(String) : null;
      if (!T || T.length > 60) return { ok: false, error: 'BAD_TIM' };
      cur.tim_json = JSON.stringify(T);
    }
    if (c.pin_tim_baru) {
      if (!validPin_(c.pin_tim_baru)) return { ok: false, error: 'BAD_PIN_FORMAT' };
      if (hash_(cur.salt, c.pin_tim_baru) === cur.pin_host_hash) return { ok: false, error: 'SAME_PIN' };
      cur.pin_tim_hash = hash_(cur.salt, c.pin_tim_baru);
    }
    sh.getRange(cur._row, 1, 1, CONFIG_HEADER.length).setValues([CONFIG_HEADER.map(function (h) { return cur[h]; })]);
    return { ok: true, role: 'host', project: publicProject_(cur, 'host') };
  } finally { lock.releaseLock(); }
}

function publicProject_(p, role) {
  var o = { id: p.id, nama: p.nama, izin_foto: p.izin_foto === 'ya', izin_video: p.izin_video === 'ya', video_max_mb: Number(p.video_max_mb) || 1024, link_video_luar: p.link_video_luar || '',
    lokasi: parse_(p.lokasi_json), tim: parse_(p.tim_json) || [], tampil_video: (parse_(p.opsi_json) || {}).tampil_video !== false, template: parse_(p.template_json), events: parse_(p.events_json) || [], hapus: parse_(p.hapus_json) || [] };
  if (role === 'host') { o.spreadsheetUrl = 'https://docs.google.com/spreadsheets/d/' + p.spreadsheet_id; o.folderUrl = 'https://drive.google.com/drive/folders/' + p.folder_id; }
  return o;
}

/* ================= Data ================= */
function sync_(p, req) {
  var recs = req.records || [];
  if (!Array.isArray(recs) || recs.length > MAX_BATCH) return { ok: false, error: 'BAD_BATCH' };
  var ss = SpreadsheetApp.openById(p.spreadsheet_id), lock = LockService.getScriptLock(), acks = [], cache = {}, gone = {};
  (parse_(p.hapus_json) || []).forEach(function (c) { gone[c] = 1; });
  lock.waitLock(25000);
  try {
    recs.forEach(function (r) {
      try {
        if (!TABLE_RE.test(String(r.table))) throw new Error('nama tabel tidak valid');
        var key = String(r.key || ''); if (!key || key.length > 120) throw new Error('kunci tidak valid');
        var evc = String((r.row && r.row.kode_event) || (r.table === 'event' ? key : ''));
        if (gone[evc]) { acks.push({ key: r.table + '|' + key, ok: true, skipped: true }); return; }
        var cols = Object.keys(r.row || {}).filter(function (k) { return /^[A-Za-z0-9_]{1,40}$/.test(k); });
        var ctx = cache[r.table] || (cache[r.table] = loadTable_(ss, r.table.toUpperCase(), cols));
        ensureCols_(ctx, cols);
        var vals = {}; cols.forEach(function (k) { vals[k] = clean_(r.row[k]); });
        vals.kunci = key; vals.diperbarui_lokal = r.updated || ''; vals.diterima_server = new Date(); vals.perangkat = device_(req); vals.dihapus = r.deleted ? 'ya' : '';
        var rowNum = ctx.index[key];
        if (rowNum) {
          var cur = ctx.sh.getRange(rowNum, 1, 1, ctx.header.length).getValues()[0];
          ctx.header.forEach(function (h, i) { if (h in vals && (vals[h] !== '' || META.indexOf(h) >= 0)) cur[i] = vals[h]; });
          ctx.sh.getRange(rowNum, 1, 1, ctx.header.length).setValues([cur]);
        } else {
          ctx.sh.appendRow(ctx.header.map(function (h) { return h in vals ? vals[h] : ''; }));
          ctx.index[key] = ctx.sh.getLastRow();
        }
        acks.push({ key: r.table + '|' + key, ok: true });
      } catch (err) { acks.push({ key: r.table + '|' + r.key, ok: false, error: String(err.message || err) }); }
    });
  } finally { lock.releaseLock(); }
  return { ok: true, acks: acks };
}

/* ================= Jadwal ketersediaan ================= */
var JD_HEAD = ['kunci', 'nama', 'tanggal', 'status', 'mulai', 'selesai', 'diperbarui', 'perangkat'];
function jadwal_(p, req) {
  var set = req.set || [];
  if (!Array.isArray(set) || set.length > 200) return { ok: false, error: 'BAD_BATCH' };
  var tim = parse_(p.tim_json) || [], ss = SpreadsheetApp.openById(p.spreadsheet_id), lock = LockService.getScriptLock(), rejected = [], rows = [];
  var HM = /^\d{2}:\d{2}$/, dev = device_(req);
  lock.waitLock(25000);
  try {
    var sh = ss.getSheetByName('JADWAL');
    if (!sh) { sh = ss.insertSheet('JADWAL'); sh.getRange(1, 1, 1, JD_HEAD.length).setValues([JD_HEAD]); sh.setFrozenRows(1); }
    var n = sh.getLastRow(), idx = {}, dirty = false;
    rows = n >= 2 ? sh.getRange(2, 1, n - 1, JD_HEAD.length).getDisplayValues() : [];
    rows.forEach(function (r, i) { idx[r[0]] = i; });
    set.forEach(function (x) {
      var nama = String(x.nama || '').trim().slice(0, 40), tgl = String(x.tanggal || ''), st = String(x.status || ''), m = String(x.mulai || ''), s = String(x.selesai || ''), up = String(x.updated || '').slice(0, 30);
      var key = nama + '|' + tgl;
      if (!nama || !/^\d{4}-\d{2}-\d{2}$/.test(tgl) || ['full', 'jam', ''].indexOf(st) < 0 || (tim.length && tim.indexOf(nama) < 0) || (st === 'jam' && !(HM.test(m) && HM.test(s) && m < s))) { rejected.push(key); return; }
      if (st !== 'jam') { m = ''; s = ''; }
      var row = [key, nama, tgl, st, m, s, up, dev];
      if (key in idx) { if (rows[idx[key]][6] > up) return; rows[idx[key]] = row; }
      else { idx[key] = rows.length; rows.push(row); }
      dirty = true;
    });
    if (dirty) sh.getRange(2, 1, rows.length, JD_HEAD.length).setNumberFormat('@').setValues(rows);
  } finally { lock.releaseLock(); }
  return { ok: true, rejected: rejected, entries: rows.map(function (r) { return { nama: r[1], tanggal: r[2], status: r[3], mulai: r[4], selesai: r[5], updated: r[6] }; }) };
}

/* ================= Hapus event (host) ================= */
function deleteEvents_(p, req) {
  var codes = req.all ? null : req.codes;
  if (!req.all && (!Array.isArray(codes) || !codes.length || codes.length > 200)) return { ok: false, error: 'BAD_EVENTS' };
  var ss = SpreadsheetApp.openById(p.spreadsheet_id), lock = LockService.getScriptLock(), removed = 0, files = 0, want = {};
  if (codes) codes.forEach(function (c) { c = String(c || '').toUpperCase(); if (/^E\d{2,3}$/.test(c)) want[c] = 1; });
  lock.waitLock(25000);
  try {
    var sh0 = configSheet_(), cur = readProjects_(sh0).filter(function (r) { return r.id === p.id; })[0];
    if (!cur) return { ok: false, error: 'NOT_FOUND' };
    if (req.all) (parse_(cur.events_json) || []).forEach(function (x) { if (x && x.code) want[x.code] = 1; });
    var ARCH = 'EVENT DIHAPUS', tz = Session.getScriptTimeZone(), stamp = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm');
    var sheets = ss.getSheets().filter(function (sh) { var n = sh.getName(); return n !== 'JADWAL' && n !== 'INFO' && n !== ARCH && sh.getLastRow() >= 2; });
    var arch = null;
    var data = sheets.map(function (sh) {
      var v = sh.getDataRange().getValues(), h = v[0].map(String), ce = h.indexOf('kode_event'), ck = sh.getName() === 'EVENT' ? h.indexOf('kunci') : -1;
      var code = function (r) { return String(ce >= 0 && r[ce] !== '' ? r[ce] : ck >= 0 ? r[ck] : ''); };
      if (req.all) v.slice(1).forEach(function (r) { var c = code(r); if (/^E\d{2,3}$/.test(c)) want[c] = 1; });
      return { sh: sh, v: v, h: h, code: (ce < 0 && ck < 0) ? null : code };
    });
    data.forEach(function (d) {
      if (!d.code) return;
      var keep = [d.v[0]], gone = [];
      d.v.slice(1).forEach(function (r) { (want[d.code(r)] ? gone : keep).push(r); });
      if (!gone.length) return;
      if (!arch) { arch = ss.getSheetByName(ARCH) || ss.insertSheet(ARCH); }
      if (arch.getMaxColumns() < d.h.length) arch.insertColumnsAfter(arch.getMaxColumns(), d.h.length - arch.getMaxColumns());
      var at = arch.getLastRow() ? arch.getLastRow() + 2 : 1, kodes = {};
      gone.forEach(function (r) { kodes[d.code(r)] = 1; });
      arch.getRange(at, 1).setValue(d.sh.getName() + ' · ' + Object.keys(kodes).sort().join(', ') + ' · dihapus ' + stamp).setFontWeight('bold');
      arch.getRange(at + 1, 1, 1, d.h.length).setValues([d.h]).setBackground('#E5E7EB').setFontWeight('bold');
      arch.getRange(at + 2, 1, gone.length, d.h.length).setValues(gone);
      var fi = d.h.indexOf('drive_file_id');
      if (fi >= 0 && d.sh.getName() === 'VIDEO') gone.forEach(function (r) { if (r[fi]) try { DriveApp.getFileById(String(r[fi])).moveTo(sub_(DriveApp.getFolderById(p.video_folder_id), '_DIHAPUS')); files++; } catch (e) {} });
      d.sh.getRange(1, 1, d.v.length, d.h.length).clearContent();
      d.sh.getRange(1, 1, keep.length, d.h.length).setValues(keep);
      removed += gone.length;
    });
    try {
      var fr = DriveApp.getFolderById(p.foto_folder_id), bin = null;
      Object.keys(want).forEach(function (c) { var it = fr.getFoldersByName(safe_(c)); while (it.hasNext()) { var f = it.next(); bin = bin || sub_(fr, '_DIHAPUS'); f.setName(f.getName() + ' (dihapus ' + stamp + ')'); f.moveTo(bin); files++; } });
    } catch (e) {}
    var hapus = parse_(cur.hapus_json) || [];
    Object.keys(want).forEach(function (c) { if (hapus.indexOf(c) < 0) hapus.push(c); });
    cur.hapus_json = JSON.stringify(hapus.slice(-500));
    cur.events_json = JSON.stringify((parse_(cur.events_json) || []).filter(function (x) { return !want[x.code]; }));
    sh0.getRange(cur._row, 1, 1, CONFIG_HEADER.length).setValues([CONFIG_HEADER.map(function (h) { return cur[h]; })]);
    return { ok: true, role: 'host', deleted: Object.keys(want), rows: removed, files: files, project: publicProject_(cur, 'host') };
  } finally { lock.releaseLock(); }
}

/* Hapus proyek (host + PIN host diketik ulang): spreadsheet, folder Foto & Video ke Sampah; baris konfigurasi dikosongkan, ID tetap terpakai. */
function deleteProject_(p, req) {
  if (hash_(p.salt, String(req.confirmPin || '')) !== p.pin_host_hash) return { ok: false, error: 'BAD_CONFIRM_PIN' };
  var lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    var sh = configSheet_(), cur = readProjects_(sh).filter(function (r) { return r.id === p.id; })[0];
    if (!cur) return { ok: false, error: 'NOT_FOUND' };
    [cur.spreadsheet_id, cur.foto_folder_id, cur.video_folder_id].forEach(function (id, i) {
      if (!id) return;
      try { (i === 0 ? DriveApp.getFileById(id) : DriveApp.getFolderById(id)).setTrashed(true); } catch (e) {}
    });
    CONFIG_HEADER.forEach(function (h) { if (h !== 'id' && h !== 'dibuat') cur[h] = ''; });
    cur.aktif = 'dihapus'; cur.catatan = 'Dihapus host ' + new Date().toISOString();
    sh.getRange(cur._row, 1, 1, CONFIG_HEADER.length).setValues([CONFIG_HEADER.map(function (h) { return cur[h]; })]);
    return { ok: true, deleted: p.id };
  } finally { lock.releaseLock(); }
}

/* ================= Foto ================= */
function photo_(p, req) {
  var id = String(req.mediaId || '');
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) return { ok: false, error: 'BAD_MEDIA_ID' };
  if (!PHOTO_MIME.test(String(req.mimeType))) return { ok: false, error: 'BAD_MIME' };
  var bytes = Utilities.base64Decode(String(req.base64 || ''));
  if (bytes.length > MAX_PHOTO_BYTES) return { ok: false, error: 'TOO_LARGE' };
  var ss = SpreadsheetApp.openById(p.spreadsheet_id), lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var sh = sheet_(ss, 'FOTO', ['mediaId', 'diterima_server', 'perangkat', 'kode_event', 'lokasi', 'jenis', 'jam_foto', 'lintang', 'bujur', 'nama_file', 'ukuran_byte', 'drive_file_id', 'link']);
    var hit = findKey_(sh, id);
    if (hit) { var v = sh.getRange(hit, 12, 1, 2).getValues()[0]; return { ok: true, duplicate: true, fileId: v[0], link: v[1] }; }
    var folder = sub_(sub_(DriveApp.getFolderById(p.foto_folder_id), safe_(req.eventId || 'TANPA-EVENT')), safe_(req.lokasi || 'UMUM'));
    var name = safe_(req.fileName || (id + '.jpg'));
    var file = folder.createFile(Utilities.newBlob(bytes, req.mimeType, name));
    sh.appendRow([id, new Date(), device_(req), clean_(req.eventId), clean_(req.lokasi), clean_(req.jenis), clean_(req.jam), clean_(req.lat), clean_(req.lon), name, bytes.length, file.getId(), file.getUrl()]);
    return { ok: true, duplicate: false, fileId: file.getId(), link: file.getUrl() };
  } finally { lock.releaseLock(); }
}

/* ================= Video (opsional) ================= */
function initVideo_(p, req) {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(String(req.mediaId || ''))) return { ok: false, error: 'BAD_MEDIA_ID' };
  if (!VIDEO_MIME.test(String(req.mimeType || ''))) return { ok: false, error: 'BAD_MIME' };
  var size = Number(req.sizeBytes), max = (Number(p.video_max_mb) || 1024) * 1048576;
  if (!(size > 0)) return { ok: false, error: 'BAD_SIZE' };
  if (size > max) return { ok: false, error: 'VIDEO_TOO_LARGE', maxMb: Number(p.video_max_mb) };
  var origin = String(req.origin || '');
  if (!ORIGINS.test(origin)) return { ok: false, error: 'BAD_ORIGIN' };
  var meta = { name: safe_(req.fileName || req.mediaId + '.mp4'), mimeType: req.mimeType, parents: [p.video_folder_id], appProperties: { mediaId: req.mediaId, project: p.id } };
  var res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,parents,webViewLink', {
    method: 'post', contentType: 'application/json; charset=UTF-8', muteHttpExceptions: true, payload: JSON.stringify(meta),
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Upload-Content-Type': req.mimeType, 'X-Upload-Content-Length': String(size), Origin: origin }
  });
  var h = res.getAllHeaders(), loc = h.Location || h.location;
  if (res.getResponseCode() !== 200 || !loc) return { ok: false, error: 'INIT_FAILED', driveStatus: res.getResponseCode() };
  return { ok: true, sessionUri: loc };
}

function finalizeVideo_(p, req) {
  var id = String(req.mediaId || ''), fileId = String(req.fileId || '');
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id) || !/^[A-Za-z0-9_-]{10,}$/.test(fileId)) return { ok: false, error: 'BAD_ID' };
  var r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + fileId + '?fields=id,name,size,mimeType,parents,webViewLink', {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true
  });
  if (r.getResponseCode() !== 200) return { ok: false, error: 'FILE_NOT_FOUND' };
  var f = JSON.parse(r.getContentText());
  if ((f.parents || []).indexOf(p.video_folder_id) < 0) return { ok: false, error: 'WRONG_FOLDER' };
  if (req.sizeBytes && String(f.size) !== String(req.sizeBytes)) return { ok: false, error: 'SIZE_MISMATCH' };
  var ss = SpreadsheetApp.openById(p.spreadsheet_id), lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var sh = sheet_(ss, 'VIDEO', ['mediaId', 'diterima_server', 'perangkat', 'kode_event', 'lokasi', 'nama_file', 'ukuran_byte', 'drive_file_id', 'link']);
    if (findKey_(sh, id)) return { ok: true, duplicate: true, link: f.webViewLink };
    sh.appendRow([id, new Date(), device_(req), clean_(req.eventId), clean_(req.lokasi), f.name, Number(f.size), f.id, f.webViewLink]);
    return { ok: true, duplicate: false, link: f.webViewLink };
  } finally { lock.releaseLock(); }
}

/* ================= Pantau (host) ================= */
function dashboard_(p) {
  var ss = SpreadsheetApp.openById(p.spreadsheet_id), tz = Session.getScriptTimeZone();
  function rows(name) {
    var sh = ss.getSheetByName(name); if (!sh || sh.getLastRow() < 2) return [];
    var v = sh.getDataRange().getValues(), h = v.shift().map(String);
    return v.map(function (r) { var o = {}; h.forEach(function (k, i) { o[k] = fmt_(r[i], tz); }); return o; }).filter(function (o) { return o.dihapus !== 'ya'; });
  }
  var ev = rows('EVENT'), lok = rows('LOKASI'), iv = rows('INTERVAL'), fb = rows('FIELD_BLANK'), ah = rows('AIR_HUJAN'), ins = rows('INSIDEN'), foto = rows('FOTO'), vid = rows('VIDEO');
  var map = {};
  function E(code) { return map[code] || (map[code] = { code: code, lokasi: {}, insiden: 0 }); }
  function Lk(code, l) { var e = E(code); return e.lokasi[l] || (e.lokasi[l] = { lok: l, botol: 0, total: 0, foto: 0, fb: '', runoff: '', berhenti: '', petugas: '', update: '', video: '' }); }
  ev.forEach(function (r) { var e = E(r.kode_event || r.kunci); e.jenis = r.jenis; e.tanggal = r.tanggal; e.hujanMulai = r.jam_hujan_mulai; e.hujanBerhenti = r.jam_hujan_berhenti; e.status = r.status; e.kondisi = r.kondisi_hujan; e.update = r.diterima_server; });
  lok.forEach(function (r) { var x = Lk(r.kode_event, r.lokasi); x.runoff = r.jam_runoff_mulai; x.berhenti = r.jam_runoff_berhenti; x.petugas = r.petugas_lapangan || [r.petugas_sampel, r.petugas_data].filter(String).join(', '); x.update = r.diterima_server; x.perangkat = r.perangkat; x.statusVideo = r.status_video; });
  iv.forEach(function (r) { var x = Lk(r.kode_event, r.lokasi); x.total++; if (r.jam_aktual) x.botol++; if (r.diterima_server > x.update) x.update = r.diterima_server; });
  fb.forEach(function (r) { Lk(r.kode_event, r.lokasi).fb = r.jam_dibuat || 'ya'; });
  foto.forEach(function (r) { Lk(r.kode_event, r.lokasi).foto++; });
  vid.forEach(function (r) { Lk(r.kode_event, r.lokasi).video = r.link; });
  ah.forEach(function (r) { var e = E(r.kode_event); e.curah = r.curah_hujan_mm; e.intensitas = r.intensitas_mm_jam; e.ahVolume = r.volume_aktual_mL; });
  ins.forEach(function (r) { E(r.kode_event).insiden++; });
  var out = Object.keys(map).sort().reverse().map(function (k) { var e = map[k]; e.lokasi = Object.keys(e.lokasi).sort().map(function (l) { return e.lokasi[l]; }); return e; });
  return { ok: true, events: out, generated: Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm:ss') };
}
function fmt_(v, tz) {
  if (v instanceof Date) return v.getFullYear() < 1901 ? Utilities.formatDate(v, tz, 'HH:mm:ss') : Utilities.formatDate(v, tz, 'yyyy-MM-dd HH:mm:ss');
  return v === null || v === undefined ? '' : v;
}

/* ================= Helper ================= */
function configSheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('CONFIG_ID');
  if (!id) throw new Error('Server belum di-setup. Jalankan setup().');
  var sh = SpreadsheetApp.openById(id).getSheetByName('PROYEK');
  var head = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String);
  var miss = CONFIG_HEADER.filter(function (h) { return head.indexOf(h) < 0; });
  if (miss.length) sh.getRange(1, head.filter(String).length + 1, 1, miss.length).setValues([miss]);
  return sh;
}
function parse_(s) { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } }
function readProjects_(sh) {
  var n = sh.getLastRow(); if (n < 2) return [];
  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  return sh.getRange(2, 1, n - 1, head.length).getValues().map(function (r, i) {
    var o = { _row: i + 2 }; head.forEach(function (h, j) { o[h] = r[j]; });
    o.id = String(o.id).toUpperCase(); o.aktif = String(o.aktif).toLowerCase(); o.izin_foto = String(o.izin_foto).toLowerCase(); o.izin_video = String(o.izin_video).toLowerCase();
    return o;
  }).filter(function (o) { return o.id; });
}
function hash_(salt, pin) {
  var d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(salt) + '|' + String(pin), Utilities.Charset.UTF_8);
  return Utilities.base64Encode(d);
}
function validPin_(pin) { return /^[A-Za-z0-9]{4,20}$/.test(String(pin || '')); }
function device_(req) { return String(req.deviceId || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40); }
function folderId_(url) {
  var s = String(url || '').trim(), m = s.match(/\/folders\/([A-Za-z0-9_-]{10,})/) || s.match(/[?&]id=([A-Za-z0-9_-]{10,})/) || s.match(/^([A-Za-z0-9_-]{20,})$/);
  return m ? m[1] : '';
}
function loadTable_(ss, name, cols) {
  var sh = sheet_(ss, name, META.concat(cols));
  var header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), index = {}, n = sh.getLastRow();
  if (n >= 2) sh.getRange(2, 1, n - 1, 1).getValues().forEach(function (r, i) { if (r[0] !== '') index[String(r[0])] = i + 2; });
  return { sh: sh, header: header, index: index };
}
function ensureCols_(ctx, cols) {
  var miss = cols.filter(function (c) { return ctx.header.indexOf(c) < 0; });
  if (!miss.length) return;
  ctx.sh.getRange(1, ctx.header.length + 1, 1, miss.length).setValues([miss]);
  ctx.header = ctx.header.concat(miss);
}
function sheet_(ss, name, header) {
  var sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); if (header) { sh.appendRow(header); sh.setFrozenRows(1); } }
  return sh;
}
function findKey_(sh, id) {
  var n = sh.getLastRow(); if (n < 2) return 0;
  var hit = sh.getRange(2, 1, n - 1, 1).createTextFinder(id).matchEntireCell(true).findNext();
  return hit ? hit.getRow() : 0;
}
function clean_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  var s = String(v).slice(0, 5000);
  return /^[=+\-@]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s) ? "'" + s : s;
}
function sub_(parent, name) { var it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : parent.createFolder(name); }
function safe_(s) { return String(s || '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

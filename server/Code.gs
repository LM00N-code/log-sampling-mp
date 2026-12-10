/**
 * Server — Log Sampling Mikroplastik (v0.2)
 * Menerima data lapangan (upsert per kunci ke Google Sheets) dan foto (ke Google Drive).
 * Video TIDAK lewat server ini.
 *
 * Script Properties: PIN, SPREADSHEET_ID, FOLDER_ID. Jalankan setup() sekali.
 */

var TABLES = ['event', 'lokasi', 'interval', 'field_blank', 'air_hujan', 'insiden', 'traffic_5menit', 'kecepatan'];
var META = ['kunci', 'diperbarui_lokal', 'diterima_server', 'perangkat', 'dihapus'];
var MAX_PHOTO_BYTES = 8 * 1024 * 1024;
var PHOTO_MIME = /^image\/(jpeg|png|webp|heic|heif)$/;
var PIN_MAX_FAIL = 5, PIN_BLOCK_SEC = 15 * 60;
var MAX_BATCH = 50;

function setup() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('SPREADSHEET_ID')) p.setProperty('SPREADSHEET_ID', SpreadsheetApp.create('Data Sampling MP').getId());
  if (!p.getProperty('FOLDER_ID')) p.setProperty('FOLDER_ID', DriveApp.createFolder('Foto Sampling MP').getId());
  if (!p.getProperty('PIN')) p.setProperty('PIN', 'GANTI-PIN-INI');
  sheet_('FOTO', ['mediaId', 'diterima_server', 'perangkat', 'kode_event', 'lokasi', 'jenis', 'jam_foto', 'lintang', 'bujur', 'nama_file', 'ukuran_byte', 'drive_file_id', 'link']);
  var ss = SpreadsheetApp.openById(p.getProperty('SPREADSHEET_ID')), s1 = ss.getSheetByName('Sheet1');
  if (s1 && ss.getSheets().length > 1) ss.deleteSheet(s1);
  Logger.log('Spreadsheet: https://docs.google.com/spreadsheets/d/' + p.getProperty('SPREADSHEET_ID'));
  Logger.log('Folder foto: https://drive.google.com/drive/folders/' + p.getProperty('FOLDER_ID'));
  Logger.log('PIN sekarang: ' + p.getProperty('PIN') + ' (ganti di Project Settings > Script Properties)');
}

function doGet() { return json_({ ok: true, service: 'log-sampling-mp', version: 2, time: new Date().toISOString() }); }

function doPost(e) {
  var t0 = Date.now(), req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'BAD_JSON' }); }
  try {
    if (req.action === 'ping') return json_({ ok: true, action: 'ping', version: 2, time: new Date().toISOString() });
    var auth = checkPin_(req);
    if (!auth.ok) return json_(auth);
    var out;
    if (req.action === 'auth') out = { ok: true };
    else if (req.action === 'sync') out = sync_(req);
    else if (req.action === 'photo') out = photo_(req);
    else out = { ok: false, error: 'UNKNOWN_ACTION' };
    out.action = req.action; out.serverMs = Date.now() - t0;
    return json_(out);
  } catch (err) {
    return json_({ ok: false, error: 'SERVER_ERROR', message: String(err && err.message || err) });
  }
}

function checkPin_(req) {
  var dev = String(req.deviceId || '').slice(0, 64);
  if (!dev) return { ok: false, error: 'NO_DEVICE' };
  var cache = CacheService.getScriptCache(), key = 'pinfail_' + dev, fails = Number(cache.get(key) || 0);
  if (fails >= PIN_MAX_FAIL) return { ok: false, error: 'PIN_LOCKED' };
  var pin = PropertiesService.getScriptProperties().getProperty('PIN');
  if (!pin || String(req.pin || '') !== pin) { cache.put(key, String(fails + 1), PIN_BLOCK_SEC); return { ok: false, error: 'BAD_PIN', remaining: PIN_MAX_FAIL - fails - 1 }; }
  cache.remove(key);
  return { ok: true };
}

/**
 * records: [{ table, key, updated, deleted, row: {kolom: nilai} }]
 * Aturan gabung: nilai kosong dari perangkat tidak menimpa isi yang sudah ada,
 * supaya beberapa HP yang memegang event yang sama tidak saling menghapus.
 */
function sync_(req) {
  var recs = req.records || [];
  if (!Array.isArray(recs) || recs.length > MAX_BATCH) return { ok: false, error: 'BAD_BATCH' };
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  var acks = [];
  try {
    var cache = {};
    recs.forEach(function (r) {
      try {
        if (TABLES.indexOf(r.table) < 0) throw new Error('tabel tidak dikenal');
        var key = String(r.key || '');
        if (!key || key.length > 120) throw new Error('kunci tidak valid');
        var ctx = cache[r.table] || (cache[r.table] = loadTable_(r.table, Object.keys(r.row || {})));
        ensureCols_(ctx, Object.keys(r.row || {}));
        var vals = {};
        Object.keys(r.row || {}).forEach(function (k) { vals[k] = clean_(r.row[k]); });
        vals.kunci = key; vals.diperbarui_lokal = r.updated || ''; vals.diterima_server = new Date(); vals.perangkat = req.deviceId;
        vals.dihapus = r.deleted ? 'ya' : '';
        var rowNum = ctx.index[key];
        if (rowNum) {
          var cur = ctx.sh.getRange(rowNum, 1, 1, ctx.header.length).getValues()[0];
          ctx.header.forEach(function (h, i) {
            if (!(h in vals)) return;
            var v = vals[h];
            if (h === 'dihapus' || v !== '' || META.indexOf(h) >= 0) cur[i] = v;
          });
          ctx.sh.getRange(rowNum, 1, 1, ctx.header.length).setValues([cur]);
        } else {
          var line = ctx.header.map(function (h) { return h in vals ? vals[h] : ''; });
          ctx.sh.appendRow(line);
          ctx.index[key] = ctx.sh.getLastRow();
        }
        acks.push({ key: r.table + '|' + key, ok: true });
      } catch (err) {
        acks.push({ key: r.table + '|' + r.key, ok: false, error: String(err.message || err) });
      }
    });
  } finally {
    lock.releaseLock();
  }
  return { ok: true, acks: acks };
}

function photo_(req) {
  var id = String(req.mediaId || '');
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) return { ok: false, error: 'BAD_MEDIA_ID' };
  if (!PHOTO_MIME.test(String(req.mimeType))) return { ok: false, error: 'BAD_MIME' };
  var bytes = Utilities.base64Decode(String(req.base64 || ''));
  if (bytes.length > MAX_PHOTO_BYTES) return { ok: false, error: 'TOO_LARGE' };
  var ev = safe_(req.eventId || 'TANPA-EVENT'), lok = safe_(req.lokasi || 'UMUM');
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var sh = sheet_('FOTO'), hit = findKey_(sh, id);
    if (hit) { var v = sh.getRange(hit, 12, 1, 2).getValues()[0]; return { ok: true, duplicate: true, fileId: v[0], link: v[1] }; }
    var folder = sub_(sub_(DriveApp.getFolderById(prop_('FOLDER_ID')), ev), lok);
    var name = safe_(req.fileName || (id + '.jpg'));
    var file = folder.createFile(Utilities.newBlob(bytes, req.mimeType, name));
    sh.appendRow([id, new Date(), req.deviceId, ev, lok, clean_(req.jenis), clean_(req.jam), clean_(req.lat), clean_(req.lon), name, bytes.length, file.getId(), file.getUrl()]);
    return { ok: true, duplicate: false, fileId: file.getId(), link: file.getUrl() };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- helper ---------- */
function loadTable_(table, cols) {
  var sh = sheet_(table.toUpperCase(), META.concat(cols));
  var header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  var index = {}, n = sh.getLastRow();
  if (n >= 2) sh.getRange(2, 1, n - 1, 1).getValues().forEach(function (r, i) { if (r[0] !== '') index[String(r[0])] = i + 2; });
  return { sh: sh, header: header, index: index };
}
function ensureCols_(ctx, cols) {
  var missing = cols.filter(function (c) { return ctx.header.indexOf(c) < 0; });
  if (!missing.length) return;
  ctx.sh.getRange(1, ctx.header.length + 1, 1, missing.length).setValues([missing]);
  ctx.header = ctx.header.concat(missing);
}
function clean_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  var s = String(v).slice(0, 5000);
  return /^[=+\-@]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s) ? "'" + s : s; // cegah formula injeksi
}
function prop_(k) { var v = PropertiesService.getScriptProperties().getProperty(k); if (!v) throw new Error('Script property ' + k + ' belum diisi. Jalankan setup().'); return v; }
function sheet_(name, header) {
  var ss = SpreadsheetApp.openById(prop_('SPREADSHEET_ID')), sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); if (header) { sh.appendRow(header); sh.setFrozenRows(1); } }
  return sh;
}
function findKey_(sh, id) {
  var n = sh.getLastRow(); if (n < 2) return 0;
  var hit = sh.getRange(2, 1, n - 1, 1).createTextFinder(id).matchEntireCell(true).findNext();
  return hit ? hit.getRow() : 0;
}
function sub_(parent, name) { var it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : parent.createFolder(name); }
function safe_(s) { return String(s || '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

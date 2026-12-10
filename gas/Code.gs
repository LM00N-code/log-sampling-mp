/**
 * PoC backend — Log Sampling Mikroplastik
 * Menguji: data -> Sheets, foto -> Drive, inisiasi resumable upload Drive,
 * finalisasi + MEDIA_MANIFEST, dan relay chunk lewat Apps Script (eksperimen).
 *
 * Konfigurasi disimpan di Script Properties (bukan di frontend):
 *   PIN, SPREADSHEET_ID, FOLDER_ID
 * Jalankan setup() sekali dari editor untuk membuat Sheet dan folder uji.
 */

var MAX_VIDEO_BYTES = 3 * 1024 * 1024 * 1024; // 3 GB
var MAX_PHOTO_BYTES = 8 * 1024 * 1024;        // 8 MB
var VIDEO_MIME = /^(video\/|application\/octet-stream$)/;
var PHOTO_MIME = /^image\/(jpeg|png|webp|heic|heif)$/;
var PIN_MAX_FAIL = 5;
var PIN_BLOCK_SEC = 15 * 60;

/* ---------- Setup ---------- */
function setup() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('SPREADSHEET_ID')) {
    var ss = SpreadsheetApp.create('POC Log Sampling MP');
    p.setProperty('SPREADSHEET_ID', ss.getId());
  }
  if (!p.getProperty('FOLDER_ID')) {
    var f = DriveApp.createFolder('POC Log Sampling MP - Media');
    p.setProperty('FOLDER_ID', f.getId());
  }
  if (!p.getProperty('PIN')) p.setProperty('PIN', 'GANTI-PIN-INI');
  sheet_('DATA_POC', ['submissionId', 'receivedAtServer', 'deviceId', 'createdAtLocal', 'table', 'payloadJson', 'appVersion']);
  sheet_('MEDIA_MANIFEST', ['mediaId', 'receivedAtServer', 'deviceId', 'kind', 'eventId', 'lokasi', 'fileName', 'mimeType', 'sizeBytes', 'driveFileId', 'webViewLink', 'uploadStatus', 'path', 'fingerprint', 'note']);
  Logger.log('Spreadsheet: https://docs.google.com/spreadsheets/d/' + p.getProperty('SPREADSHEET_ID'));
  Logger.log('Folder: https://drive.google.com/drive/folders/' + p.getProperty('FOLDER_ID'));
  Logger.log('PIN sekarang: ' + p.getProperty('PIN') + ' (ganti di Project Settings > Script Properties)');
  // Memicu izin Drive API lewat UrlFetch
  UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/about?fields=user', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
}

/* ---------- HTTP ---------- */
function doGet() {
  return json_({ ok: true, service: 'log-sampling-mp-poc', time: new Date().toISOString() });
}

function doPost(e) {
  var t0 = Date.now(), req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'BAD_JSON', message: String(err) });
  }
  try {
    var action = String(req.action || '');
    if (action === 'ping') return json_({ ok: true, action: action, time: new Date().toISOString(), bytesIn: e.postData.contents.length });
    var auth = checkPin_(req);
    if (!auth.ok) return json_(auth);
    var out;
    switch (action) {
      case 'data': out = saveData_(req); break;
      case 'photo': out = savePhoto_(req); break;
      case 'initUpload': out = initUpload_(req); break;
      case 'finalize': out = finalize_(req); break;
      case 'relayInit': out = relayInit_(req); break;
      case 'relayChunk': out = relayChunk_(req); break;
      default: out = { ok: false, error: 'UNKNOWN_ACTION' };
    }
    out.action = action;
    out.serverMs = Date.now() - t0;
    out.bytesIn = e.postData.contents.length;
    return json_(out);
  } catch (err) {
    return json_({ ok: false, error: 'SERVER_ERROR', message: String(err && err.message || err), serverMs: Date.now() - t0 });
  }
}

/* ---------- PIN + batas percobaan per perangkat ---------- */
function checkPin_(req) {
  var dev = String(req.deviceId || '').slice(0, 64);
  if (!dev) return { ok: false, error: 'NO_DEVICE' };
  var cache = CacheService.getScriptCache(), key = 'pinfail_' + dev;
  var fails = Number(cache.get(key) || 0);
  if (fails >= PIN_MAX_FAIL) return { ok: false, error: 'PIN_LOCKED', message: 'Terlalu banyak PIN salah. Coba lagi 15 menit.' };
  var pin = PropertiesService.getScriptProperties().getProperty('PIN');
  if (!pin || String(req.pin || '') !== pin) {
    cache.put(key, String(fails + 1), PIN_BLOCK_SEC);
    return { ok: false, error: 'BAD_PIN', remaining: PIN_MAX_FAIL - fails - 1 };
  }
  cache.remove(key);
  return { ok: true };
}

/* ---------- Data (idempoten) ---------- */
function saveData_(req) {
  var id = String(req.submissionId || '');
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) return { ok: false, error: 'BAD_SUBMISSION_ID' };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = sheet_('DATA_POC'), row = findRow_(sh, id);
    if (row) return { ok: true, duplicate: true, row: row };
    sh.appendRow([id, new Date(), req.deviceId, req.createdAtLocal || '', String(req.table || ''), JSON.stringify(req.row || {}).slice(0, 45000), req.appVersion || '']);
    return { ok: true, duplicate: false, row: sh.getLastRow() };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Foto (kecil, lewat Apps Script) ---------- */
function savePhoto_(req) {
  var id = String(req.mediaId || '');
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) return { ok: false, error: 'BAD_MEDIA_ID' };
  if (!PHOTO_MIME.test(String(req.mimeType))) return { ok: false, error: 'BAD_MIME' };
  var bytes = Utilities.base64Decode(String(req.base64 || ''));
  if (bytes.length > MAX_PHOTO_BYTES) return { ok: false, error: 'TOO_LARGE' };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = sheet_('MEDIA_MANIFEST'), row = findRow_(sh, id);
    if (row) return { ok: true, duplicate: true, row: row };
    var folder = DriveApp.getFolderById(prop_('FOLDER_ID'));
    var name = safeName_(req.fileName || (id + '.jpg'));
    var file = folder.createFile(Utilities.newBlob(bytes, req.mimeType, name));
    sh.appendRow([id, new Date(), req.deviceId, 'photo', req.eventId || '', req.lokasi || '', name, req.mimeType, bytes.length, file.getId(), file.getUrl(), 'COMPLETE', 'apps-script', '', '']);
    return { ok: true, duplicate: false, fileId: file.getId(), sizeBytes: bytes.length };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Video: inisiasi resumable upload langsung ke Drive ---------- */
function initUpload_(req) {
  var v = validateVideo_(req);
  if (!v.ok) return v;
  var meta = { name: safeName_(req.fileName), mimeType: req.mimeType, parents: [prop_('FOLDER_ID')], appProperties: { mediaId: req.mediaId } };
  var headers = {
    Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
    'X-Upload-Content-Type': req.mimeType,
    'X-Upload-Content-Length': String(req.sizeBytes)
  };
  // Eksperimen PoC: ikutkan Origin frontend agar sesi mengizinkan browser (CORS).
  if (req.withOrigin && /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(String(req.origin || ''))) headers.Origin = req.origin;
  var res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,mimeType,parents,webViewLink', {
    method: 'post', contentType: 'application/json; charset=UTF-8', headers: headers,
    payload: JSON.stringify(meta), muteHttpExceptions: true
  });
  var code = res.getResponseCode(), h = res.getAllHeaders();
  var loc = h.Location || h.location;
  if (code !== 200 || !loc) return { ok: false, error: 'INIT_FAILED', driveStatus: code, body: res.getContentText().slice(0, 500) };
  return { ok: true, sessionUri: loc, withOrigin: !!headers.Origin };
}

/* ---------- Finalisasi: verifikasi file di Drive + MEDIA_MANIFEST ---------- */
function finalize_(req) {
  var id = String(req.mediaId || ''), fileId = String(req.fileId || '');
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id) || !/^[A-Za-z0-9_-]{10,}$/.test(fileId)) return { ok: false, error: 'BAD_ID' };
  var r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + fileId + '?fields=id,name,size,mimeType,parents,webViewLink,appProperties', {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true
  });
  if (r.getResponseCode() !== 200) return { ok: false, error: 'FILE_NOT_FOUND', driveStatus: r.getResponseCode() };
  var f = JSON.parse(r.getContentText());
  if ((f.parents || []).indexOf(prop_('FOLDER_ID')) < 0) return { ok: false, error: 'WRONG_FOLDER' };
  if (req.sizeBytes && String(f.size) !== String(req.sizeBytes)) return { ok: false, error: 'SIZE_MISMATCH', driveSize: f.size };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = sheet_('MEDIA_MANIFEST'), row = findRow_(sh, id);
    if (row) return { ok: true, duplicate: true, row: row, webViewLink: f.webViewLink };
    sh.appendRow([id, new Date(), req.deviceId, 'video', req.eventId || '', req.lokasi || '', f.name, f.mimeType, Number(f.size), f.id, f.webViewLink, 'COMPLETE', req.path || 'direct', req.fingerprint || '', '']);
    return { ok: true, duplicate: false, row: sh.getLastRow(), webViewLink: f.webViewLink, sizeBytes: Number(f.size) };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Eksperimen: relay chunk lewat Apps Script ---------- */
function relayInit_(req) {
  var v = validateVideo_(req);
  if (!v.ok) return v;
  req.withOrigin = false;
  var r = initUpload_(req);
  if (!r.ok) return r;
  // Session URI disimpan di server; browser tidak menerimanya pada jalur relay.
  CacheService.getScriptCache().put('relay_' + req.mediaId, r.sessionUri, 6 * 60 * 60);
  return { ok: true, relay: true };
}

function relayChunk_(req) {
  var uri = CacheService.getScriptCache().get('relay_' + String(req.mediaId || ''));
  if (!uri) return { ok: false, error: 'NO_RELAY_SESSION' };
  var total = Number(req.total), start = Number(req.start);
  var opt = { method: 'put', muteHttpExceptions: true, headers: {} };
  if (req.statusOnly) {
    opt.headers['Content-Range'] = 'bytes */' + total;
  } else {
    var bytes = Utilities.base64Decode(String(req.base64 || ''));
    opt.payload = bytes;
    opt.contentType = 'application/octet-stream';
    opt.headers['Content-Range'] = 'bytes ' + start + '-' + (start + bytes.length - 1) + '/' + total;
  }
  var res = UrlFetchApp.fetch(uri, opt), code = res.getResponseCode(), h = res.getAllHeaders();
  var out = { ok: code === 200 || code === 201 || code === 308, driveStatus: code, range: h.Range || h.range || null };
  if (code === 200 || code === 201) out.file = JSON.parse(res.getContentText());
  else if (!out.ok) out.body = res.getContentText().slice(0, 300);
  return out;
}

/* ---------- Helper ---------- */
function validateVideo_(req) {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(String(req.mediaId || ''))) return { ok: false, error: 'BAD_MEDIA_ID' };
  if (!VIDEO_MIME.test(String(req.mimeType || ''))) return { ok: false, error: 'BAD_MIME' };
  var n = Number(req.sizeBytes);
  if (!(n > 0) || n > MAX_VIDEO_BYTES) return { ok: false, error: 'BAD_SIZE' };
  if (!req.fileName) return { ok: false, error: 'NO_NAME' };
  return { ok: true };
}
function prop_(k) {
  var v = PropertiesService.getScriptProperties().getProperty(k);
  if (!v) throw new Error('Script property ' + k + ' belum diisi. Jalankan setup().');
  return v;
}
function sheet_(name, header) {
  var ss = SpreadsheetApp.openById(prop_('SPREADSHEET_ID'));
  var sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); if (header) { sh.appendRow(header); sh.setFrozenRows(1); } }
  return sh;
}
function findRow_(sh, id) {
  var n = sh.getLastRow();
  if (n < 2) return 0;
  var hit = sh.getRange(2, 1, n - 1, 1).createTextFinder(id).matchEntireCell(true).findNext();
  return hit ? hit.getRow() : 0;
}
function safeName_(s) {
  return String(s || 'file').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120);
}
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

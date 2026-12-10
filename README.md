# Log Sampling Mikroplastik

Aplikasi lapangan (PWA, tanpa build) untuk mencatat sampling air limpasan jalan: timer sejak runoff, interval sampel, parameter lapangan, debit, field blank, air hujan, insiden, foto, dan hitung traffic dari video.

- Aplikasi: https://lm00n-code.github.io/log-sampling-mp/
- Data tersimpan di HP (IndexedDB) dan dikirim ke Google Sheets lewat Google Apps Script; foto dikirim ke Google Drive. Video tidak lewat aplikasi.
- Bisa dibuka tanpa sinyal setelah pernah dibuka sekali (service worker).

## Struktur

| Path | Isi |
|---|---|
| `index.html`, `css/`, `js/` | Aplikasi (`store.js` penyimpanan lokal, `sync.js` sinkronisasi, `app.js` tampilan) |
| `sw.js`, `manifest.webmanifest`, `icons/` | PWA |
| `server/` | Kode Google Apps Script + panduan pasang |
| `poc/`, `gas/` | Arsip PoC upload (Tahap 1) |

File di repo ini tidak memuat data sampling apa pun.

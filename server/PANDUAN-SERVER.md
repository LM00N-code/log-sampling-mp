# Server Lapangan (v0.3) — satu server untuk banyak proyek

Server dipasang **sekali** oleh pengelola (satu akun Google khusus). Setelah itu:

- **Host** membuat proyek dari aplikasi: nama, ID proyek, PIN tim, PIN host, dan link folder Google Drive.
- **Tim** bergabung dari aplikasi dengan ID proyek + PIN tim.
- Data masuk ke spreadsheet di folder proyek; foto ke subfolder `Foto`; video (bila diizinkan host) ke `Video`.

## Pemasangan oleh pengelola (lewat clasp)

1. Login ke akun Google khusus server, buka https://script.google.com/home/usersettings → nyalakan **Google Apps Script API**.
2. Di laptop: `clasp login` (login dengan akun server), lalu dari folder `server/`: `clasp create --type webapp --title "Server Lapangan"` → `clasp push`.
3. Buka proyek di editor (`clasp open`), jalankan **`setup`** sekali dan izinkan aksesnya. Execution log menampilkan link spreadsheet konfigurasi dan email server.
4. Deploy: `clasp deploy --description "v0.3"` (Web app: Execute as Me, Anyone). Salin URL `/exec` ke `js/config.js` (`SERVER_URL`).
5. Update berikutnya: `clasp push` lalu `clasp deploy -i <deploymentId>` supaya URL tetap sama.

## Spreadsheet konfigurasi (`Server Lapangan - Konfigurasi`, sheet `PROYEK`)

Satu baris per proyek. PIN disimpan sebagai hash (tidak bisa dibaca). Pengelola bisa:
- menonaktifkan proyek: `aktif = tidak`,
- membatasi jumlah proyek: Script Property `MAX_PROJECTS` (default 30).

Host mengatur izin foto/video, batas ukuran video, link folder dosen, dan PIN tim dari **Panel host** di aplikasi.

## Keamanan

- Akses = ID proyek + PIN. Salah 5 kali dari satu perangkat → terkunci 15 menit untuk proyek itu.
- PIN host terpisah dari PIN tim; hanya host yang bisa mengubah pengaturan proyek.
- Server hanya menulis ke folder yang dibagikan ke akun server. Folder "Anyone with the link: Editor" bisa diubah siapa pun yang memegang link; lebih aman dibagikan ke email server saja.
- File yang dibuat server memakai kuota akun server.

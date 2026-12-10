# Panduan PoC Upload (Tahap 1)

Tujuan: membuktikan jalur **data → Sheets**, **foto → Drive**, dan **video langsung ke Drive (resumable)** bekerja dari HP, sebelum aplikasi v0.2 dibangun.

Halaman uji: https://lm00n-code.github.io/log-sampling-mp/poc/

## A. Pasang Apps Script (sekali, ±10 menit, di laptop)

1. Buka https://script.google.com → **New project**. Beri nama `PoC Log Sampling MP`.
2. Hapus isi `Code.gs`, lalu tempel isi file [`gas/Code.gs`](../gas/Code.gs).
3. Klik ⚙ **Project Settings** → centang **Show "appsscript.json" manifest file in editor**. Kembali ke Editor, buka `appsscript.json`, ganti isinya dengan [`gas/appsscript.json`](../gas/appsscript.json). Simpan.
4. Di editor, pilih fungsi **`setup`** di toolbar → **Run**.
   - Muncul permintaan izin → pilih akun → *Advanced* → *Go to PoC Log Sampling MP (unsafe)* → **Allow**. ("unsafe" muncul karena skrip buatan sendiri yang belum diverifikasi Google.)
   - Buka **Execution log**: ada link Spreadsheet dan folder Drive uji yang baru dibuat.
5. Ganti PIN: ⚙ **Project Settings** → **Script Properties** → ubah nilai `PIN` dari `GANTI-PIN-INI` menjadi PIN pilihanmu.
6. **Deploy** → **New deployment** → ⚙ *Select type* → **Web app**.
   - Execute as: **Me**
   - Who has access: **Anyone**
   - **Deploy** → salin **Web app URL** (berakhiran `/exec`).

> Kalau kode Apps Script diubah, pakai **Deploy → Manage deployments → ✏ Edit → Version: New version**, supaya URL tetap sama.

## B. Uji di HP (Android Chrome, lalu iPhone Safari)

1. Buka halaman uji di HP. Isi **URL Web App**, **PIN**, lalu **Simpan** → **Tes koneksi**.
2. Jalankan berurutan:
   1. **Uji data**.
   2. **Kirim foto** (ambil satu foto apa saja).
   3. Video, sumber *File uji buatan* 5 MB, mode **3a** → Mulai upload.
   4. Ulangi mode **3b**.
   5. Mode 3a dengan **60 MB** dan centang **Putuskan setelah 2 chunk** → Mulai, lalu **Lanjutkan upload tertunda**.
   6. Coba juga resume setelah **menutup tab** lalu membuka lagi halaman uji → Lanjutkan.
   7. Mode **5 relay** dengan 5 MB, lalu 60 MB.
   8. Sumber **Pilih video dari HP** (video 1–2 menit) mode 3a.
   9. Khusus iPhone: bagian **Bandingkan pilihan file** — pilih video yang sama dari Galeri lalu dari app Files.
   10. iPhone mode PWA: Safari → Bagikan → *Tambahkan ke Layar Utama*, buka dari ikon, ulangi langkah 3 dan 5.
3. Tekan **Salin laporan** → tempel ke Claude. Satu laporan per perangkat.

Pakai WiFi untuk uji 60 MB ke atas.

## C. Setelah PoC

- File uji ada di folder `POC Log Sampling MP - Media` di Drive. Boleh dihapus setelah laporan dikirim.
- Spreadsheet `POC Log Sampling MP` berisi sheet `DATA_POC` dan `MEDIA_MANIFEST`.
- Jangan pakai deployment PoC untuk data sampling asli.

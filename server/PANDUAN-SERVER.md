# Panduan Server (v0.2)

Server ini menerima **data lapangan** (ke Google Sheets) dan **foto** (ke Google Drive). Video tidak lewat server ini.

## Pasang (sekali, ±10 menit)

1. Buka https://script.google.com → **New project** → beri nama `Server Log Sampling MP`. (Buat proyek baru, jangan pakai proyek PoC.)
2. Tempel isi [`Code.gs`](Code.gs) ke `Code.gs`.
3. ⚙ **Project Settings** → centang *Show "appsscript.json"* → ganti isinya dengan [`appsscript.json`](appsscript.json). Simpan.
4. Pilih fungsi **`setup`** → **Run** → izinkan akses (*Advanced → Go to … (unsafe) → Allow*).
   *Execution log* menampilkan link spreadsheet **Data Sampling MP** dan folder **Foto Sampling MP**.
5. ⚙ **Project Settings → Script Properties** → ganti `PIN` dengan PIN tim.
6. **Deploy → New deployment → Web app**: Execute as **Me**, Who has access **Anyone** → salin URL `/exec`.
7. Di setiap HP: aplikasi → **Setelan** → isi **Alamat server** dan **PIN** → **Tes koneksi**.

Kalau kode diubah: **Deploy → Manage deployments → ✏ → Version: New version** (URL tetap).

## Isi spreadsheet

Satu sheet per tabel: `EVENT`, `LOKASI`, `INTERVAL`, `FIELD_BLANK`, `AIR_HUJAN`, `INSIDEN`, `TRAFFIC_5MENIT`, `KECEPATAN`, `FOTO`.

- Kolom `kunci` = kode unik baris (mis. `E01-LLT-T05`). Satu kode = satu baris; data yang diperbarui menimpa baris yang sama.
- Isian **kosong** dari HP tidak menimpa isian yang sudah ada (aman bila beberapa HP memegang event yang sama).
- Baris insiden/kecepatan yang dihapus di HP ditandai `dihapus = ya`, tidak dihapus dari sheet.
- Foto tersimpan di `Foto Sampling MP/<event>/<lokasi>/`.

## Keamanan

- PIN hanya kode akses tim. Ganti PIN di Script Properties bila bocor; HP tim cukup mengisi PIN baru.
- 5 kali PIN salah dari satu perangkat → dikunci 15 menit.
- Spreadsheet dan folder foto privat milikmu; bagikan ke koordinator/dosen lewat tombol *Share* Google seperti biasa.

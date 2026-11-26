# SIDIK & E-Learning — IAI Sukabumi

Implementasi `PRD_SIDIK_ELearning_IAI_Sukabumi.md` sebagai **dua sistem terpisah** (NFR-15):

| Sistem | Folder | Port dev | Database |
| --- | --- | --- | --- |
| **Sistem 1 — SIDIK** (akademik, keuangan, layanan, SSO Identity Provider, Integration API) | `./` | 3000 | `sidik_db` |
| **Sistem 2 — E-Learning** (kelas daring, materi, tugas, kuis/ujian, presensi, forum, nilai) | `./elearning` | 3001 | `elearning_db` |

Keduanya Next.js 16 (App Router) + MySQL/MariaDB (XAMPP), terhubung lewat SSO OIDC dan Integration API.

## Menjalankan SIDIK

1. Nyalakan **MySQL** dari XAMPP Control Panel.
2. `cp .env.example .env.local` lalu isi `AUTH_SECRET` (string acak panjang). Variabel lain opsional untuk development.
3. Buat tabel & data:
   ```bash
   npm install
   npm run db:setup   # schema.sql + data-master.sql (MENGHAPUS tabel SIDIK lama)
   npm run db:demo    # opsional: data-demo.sql + data-demo-akademik.sql
   ```
   Database lama yang sudah berisi data (tanpa menghapus): `npm run db:migrasi` (konfirmasi pembayaran) lalu
   `npm run db:migrasi-sprint4` (keuangan Sprint 4, surat, cuti, PDDikti, dsb.).
4. `npm run dev` → http://localhost:3000

### Akun demo (password `password123`, hanya bila data demo diimpor)

| Peran | Login | Catatan |
| --- | --- | --- |
| Mahasiswa | `0102523025` / `hasan.yusuf@iais.ac.id` | Semester 5, KRS disetujui, riwayat nilai 4 semester |
| Mahasiswa | `0102523026` | Semester 3, belum KRS (uji validasi bentrok/prasyarat), UKT dicicil |
| Mahasiswa | `0102523027` | PAI semester 3, KRS menunggu persetujuan PA |
| Mahasiswa | `0102523028` | Mahasiswa baru, KRS terkunci karena tagihan belum lunas |
| Dosen | `0412345678` | Dosen PA & pengampu SI; role tambahan **Kaprodi SI** (pengalih role di header) |
| Dosen | `0415058801` | Pengampu SI |
| Dosen | `0401078503` | Pengampu PAI, PA Rizki; role tambahan **Kaprodi PAI** |
| BAAK | `baak` | Master data, kelas & jadwal, publikasi nilai, pengumuman, surat, status mahasiswa, PDDikti |
| Admin Keuangan | `keuangan` | Tagihan, tarif UKT, konfirmasi, keringanan, rekonsiliasi, laporan |
| Pimpinan | `pimpinan` | Dashboard eksekutif, keringanan |
| Superadmin | `superadmin` | Pengguna, hak akses, client SSO, audit log, konfigurasi |

CAPTCHA login peka huruf besar/kecil. Periode KRS & input nilai pada data demo sengaja dibuka lebar agar dapat dicoba.

## Menjalankan E-Learning

1. Di SIDIK, login **superadmin** → **Client SSO** → daftarkan client `elearning`:
   - Redirect URI `http://localhost:3001/auth/callback`
   - Post-logout URI `http://localhost:3001/`
   - Back-channel logout `http://localhost:3001/auth/backchannel-logout`
   - Webhook URL `http://localhost:3001/api/webhook`
   - centang semua scope API, client confidential → salin **client secret** yang tampil sekali.
2. Di SIDIK **Konfigurasi Institusi**, isi `elearning_url` = `http://localhost:3001` (menu E-Learning menjadi launcher SSO).
3. ```bash
   cd elearning
   cp .env.example .env.local   # isi ELEARNING_CLIENT_SECRET
   npm install
   npm run db:setup             # database elearning_db
   npm run dev                  # http://localhost:3001
   ```
4. Login E-Learning selalu lewat SIDIK. Kelas & peserta tersinkron otomatis dari kelas terpublikasi dan KRS disetujui
   (webhook + job terjadwal). Login sebagai superadmin SIDIK = **Admin E-Learning** (menu Administrasi → *Sinkron Kelas*).

## Job terjadwal (cron)

| Sistem | Perintah (tiap 5–15 menit) | Isi |
| --- | --- | --- |
| SIDIK | `curl -H "Authorization: Bearer $CRON_SECRET" https://sidik…/api/cron` | Rekonsiliasi status pembayaran, pengingat tagihan H-7/H-3/H-1, kirim email/WA, webhook ke E-Learning |
| E-Learning | `curl -H "Authorization: Bearer $CRON_SECRET" https://elearning…/api/cron` | Sinkron kelas & peserta, tutup attempt kuis yang waktunya habis, pengingat tenggat tugas |
| SIDIK | `0 2 * * * npm run db:backup` | Backup harian terkompresi, retensi 30 hari (`npm run db:restore <berkas> --ya` untuk pulihkan) |

## Cakupan per sprint (SIDIK)

| Sprint | Fitur |
| --- | --- |
| 1 | Login/session/CAPTCHA, dashboard, biodata, pengumuman, navigasi, Coming Soon, responsif, simulasi pembayaran manual (6.4.1) |
| 2 | RBAC multi-role (`izin_role`, pengalih role, 403 + audit), portal staf & dashboard per role, lupa/ganti password, kunci akun 5× gagal, master fakultas/prodi/kurikulum/MK/prasyarat/ruang/dosen/mahasiswa + impor CSV + Dosen PA massal, tahun & kalender akademik, kelas & jadwal + deteksi bentrok, KRS (BR-SD-01..05) + persetujuan PA, nilai (input → validasi Kaprodi → publikasi BAAK → koreksi), KHS/transkrip/IPS/IPK, pengumuman bertarget & terjadwal, pusat notifikasi, audit log, konfigurasi, SSO Identity Provider OIDC (PKCE, RS256, JWKS, introspeksi, single logout) |
| 3 | Integration API (`/api/integrasi/v1`, OpenAPI), webhook keluar + retry + log integrasi, launcher E-Learning, monitoring perwalian, edit kontak/foto + pengajuan perubahan data identitas |
| 4 | Golongan & tarif UKT (riwayat), jenis biaya, generate → pratinjau → draf → terbit tagihan, VA/QRIS (provider `simulator`/`midtrans`) + callback bertanda tangan & idempoten + KRS terbuka otomatis, kuitansi ber-QR, konfirmasi bukti transfer, cicilan/keringanan/dispensasi, pengingat & email/WhatsApp, rekonsiliasi settlement, laporan keuangan & akademik + ekspor, dashboard eksekutif, layanan surat ber-QR, status & cuti akademik, kartu ujian, ekspor PDDikti (format Neo Feeder), backup/restore, header keamanan |

Dokumen resmi (KRS, KHS, transkrip, kartu ujian, kuitansi, surat) memiliki kode verifikasi yang dapat dicek publik di `/verifikasi/<kode>`.

## Yang membutuhkan keputusan/akses kampus

- **Payment gateway**: set `PAYMENT_PROVIDER=midtrans` + `MIDTRANS_SERVER_KEY` setelah merchant aktif (default `simulator` untuk sandbox).
- **SMTP & WhatsApp**: isi `SMTP_*` dan `WA_API_URL`/`WA_API_TOKEN`; tanpa itu email/WA dicatat sebagai *dilewati*.
- **PDDikti**: ekspor CSV format Neo Feeder sudah tersedia; sinkron langsung butuh akses Web Service Feeder kampus.
- **Data asli**: rekening resmi (`konfirmasi_rekening_tujuan`), pejabat penandatangan, tarif UKT aktual, dan logo resolusi tinggi.

## Struktur

```
database/                    schema, data master/demo, migrasi
scripts/                     db.mjs, backup.mjs, restore.mjs, gen-demo-akademik.py
src/lib/                     rbac, session, akademik, krs, keuangan, pelunasan, pembayaran/, oidc, integrasi, notifikasi, …
src/app/(portal)/            portal mahasiswa
src/app/staf/                portal staf (dosen, Kaprodi, BAAK, pimpinan, superadmin)
src/app/admin-keuangan/      portal Admin Keuangan
src/app/oauth/, .well-known/ SSO Identity Provider
src/app/api/integrasi/       Integration API untuk E-Learning
elearning/                   Sistem 2 — E-Learning (aplikasi terpisah)
```

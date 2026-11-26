# E-Learning IAI Sukabumi (Sistem 2)

Aplikasi pembelajaran daring yang terpisah dari SIDIK (basis data, kredensial, dan deployment sendiri — NFR-15).
Lihat README di folder induk untuk langkah pendaftaran client SSO di SIDIK.

```bash
cp .env.example .env.local   # isi ELEARNING_CLIENT_SECRET dari SIDIK
npm install
npm run db:setup             # membuat elearning_db (menghapus tabel E-Learning lama)
npm run dev                  # http://localhost:3001
```

| Fitur | Implementasi |
| --- | --- |
| Login SSO (FR-EL-15) | `/login` → SIDIK OIDC (PKCE), `/auth/callback` verifikasi ID token RS256 via JWKS; back-channel logout `/auth/backchannel-logout`; introspeksi berkala (akun nonaktif/logout di SIDIK memutus session) |
| Kelas otomatis (FR-EL-01/02) | `src/lib/sync.ts`: kelas terpublikasi + 16 pertemuan default + bobot default; peserta dari KRS disetujui; batal KRS → nonaktif (data tetap); webhook `/api/webhook` + `/api/cron` |
| Materi (FR-EL-03/17) | Berkas/tautan/teks per pertemuan, jadwal terbit, tautan Zoom/Meet |
| Tugas (FR-EL-04/05/06) | Tenggat, terlambat ditandai/ditolak, tipe & ukuran berkas, versi pengumpulan, nilai & feedback |
| Bank soal & kuis (FR-EL-07/08/18/19) | PG, benar/salah, isian, esai; jadwal, durasi, acak, percobaan; timer server; autosave; nilai otomatis objektif; esai manual; syarat presensi UAS |
| Presensi (FR-EL-09/14) | Manual oleh dosen atau kode/QR berbatas waktu; rekap & syarat minimal |
| Forum (FR-EL-10) | Topik per kelas/pertemuan, balasan berjenjang, sematkan/tutup/hapus, notifikasi balasan |
| Nilai (FR-EL-11/12/20) | Bobot komponen (total 100%), rekap otomatis + input manual, kirim batch ke SIDIK (idempotency key), status validasi, terkunci setelah publikasi |
| Monitoring & admin (FR-EL-21..24) | Laporan aktivitas per kelas + ekspor, log sinkron + sinkron ulang, konfigurasi, audit log |

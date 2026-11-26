# Panduan Pengguna SIDIK & E-Learning IAI Sukabumi

**SIDIK** adalah sistem akademik, keuangan, dan layanan mahasiswa. **E-Learning** adalah ruang kelas daring yang dimasuki memakai akun SIDIK yang sama.

## Daftar Isi

1. [Alamat akses](#1-alamat-akses)
2. [Akun dan hak akses](#2-akun-dan-hak-akses)
3. [Masuk, password, dan keluar](#3-masuk-password-dan-keluar)
4. [Panduan Mahasiswa](#4-panduan-mahasiswa)
5. [Panduan Dosen](#5-panduan-dosen)
6. [Panduan Kaprodi](#6-panduan-kaprodi)
7. [Panduan BAAK](#7-panduan-baak)
8. [Panduan Admin Keuangan](#8-panduan-admin-keuangan)
9. [Panduan Pimpinan](#9-panduan-pimpinan)
10. [Panduan Superadmin](#10-panduan-superadmin)
11. [Panduan E-Learning](#11-panduan-e-learning)
12. [Cek keaslian dokumen](#12-cek-keaslian-dokumen)
13. [Kendala umum](#13-kendala-umum)

---

## 1. Alamat akses

| Halaman | Alamat resmi | Alamat uji coba (lokal) |
| --- | --- | --- |
| SIDIK (login) | _(diisi setelah online)_ | http://localhost:3000/login |
| Lupa password | _(diisi)_/lupa-password | http://localhost:3000/lupa-password |
| E-Learning | _(diisi setelah online)_ | http://localhost:3001 |
| Cek keaslian dokumen | _(diisi)_/verifikasi/`<kode>` | http://localhost:3000/verifikasi/`<kode>` |

Setelah login, SIDIK otomatis membuka halaman sesuai peran:

| Peran | Halaman awal |
| --- | --- |
| Mahasiswa | `/dashboard` |
| Admin Keuangan | `/admin-keuangan` |
| Dosen, Kaprodi, BAAK, Pimpinan, Superadmin | `/staf` |

---

## 2. Akun dan hak akses

### 2.1 Cara mendapatkan akun

| Peran | Username | Password awal | Dibuat oleh |
| --- | --- | --- | --- |
| Mahasiswa | NIM (atau email terdaftar) | NIM | BAAK / Superadmin |
| Dosen | NIDN (atau email terdaftar) | NIDN | BAAK / Superadmin |
| Kaprodi | Akun dosen yang diberi peran tambahan | Sama dengan akun dosen | Superadmin |
| BAAK, Admin Keuangan, Pimpinan, Superadmin | Ditentukan saat dibuat | Password sementara acak | Superadmin |

> **Penting:** segera ganti password awal setelah login pertama. Sistem tidak memaksa penggantian, sedangkan NIM dan NIDN mudah diketahui orang lain.

### 2.2 Ringkasan hak akses

| Fitur | Mahasiswa | Dosen | Kaprodi | BAAK | Keuangan | Pimpinan | Superadmin |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| KRS | Isi | Setujui (bimbingan) | Setujui (prodi) | Kelola | Lihat | Lihat | Lihat |
| Nilai | Lihat | Input | Validasi | Publikasi & koreksi | – | Lihat | Lihat |
| Kelas & jadwal | Lihat | Lihat (diampu) | Lihat | Kelola | – | Lihat | Lihat |
| Master data | – | Lihat | Lihat | Kelola | Lihat | Lihat | Kelola |
| Tagihan | Lihat & bayar | – | – | Lihat | Kelola | Lihat | Lihat |
| Cicilan & keringanan | Ajukan | – | – | – | Putuskan | Putuskan | Lihat |
| Surat | Ajukan | – | – | Proses | – | – | Lihat |
| Pengumuman | Baca | Baca | Baca | Kelola | Buat & ubah | Buat | Kelola |
| Laporan / dashboard eksekutif | – | – | Ya | Ya | Ya | Ya | Ya |
| Pengguna & hak akses | – | – | – | – | – | Lihat | Kelola |

Ini adalah pengaturan awal. Superadmin dapat mengubahnya lewat **Hak Akses Role**.

Bila akun memiliki lebih dari satu peran (misalnya Dosen dan Kaprodi), gunakan **pengalih peran** di bagian atas halaman.

---

## 3. Masuk, password, dan keluar

### Masuk

1. Buka halaman login.
2. Isi **NIM / Username** (boleh juga email terdaftar).
3. Isi **Password**.
4. Ketik kode **CAPTCHA** persis seperti pada gambar. **Huruf besar dan kecil dibedakan.** Tekan tombol muat ulang bila kode sulit dibaca.
5. Klik tombol masuk.

Aturan keamanan:

- Password salah **5 kali berturut-turut** mengunci akun selama **15 menit**.
- Sesi berlaku **8 jam**, atau **30 hari** bila mencentang **Ingat Saya**.
- Jangan centang **Ingat Saya** di komputer bersama.

### Lupa password

1. Klik **Lupa Password?** di halaman login.
2. Isi NIM, NIDN, username, atau email terdaftar.
3. Buka email Anda (periksa juga folder spam), lalu klik tautan reset. Tautan berlaku **30 menit** dan hanya sekali pakai.
4. Bila email tidak diterima, hubungi BAAK dengan membawa KTM atau identitas.

### Ganti password

- Mahasiswa: menu **Biodata → Ganti Password**.
- Staf dan dosen: menu **Akun → Ganti Password**.

Password baru minimal **8 karakter**, mengandung huruf dan angka. Setelah diganti, sesi di perangkat lain otomatis berakhir.

### Keluar

Klik **Keluar**. Sesi E-Learning yang terhubung ikut berakhir.

---

## 4. Panduan Mahasiswa

### 4.1 Menu

| Menu | Isi |
| --- | --- |
| Halaman Utama | Identitas, agenda, pengumuman, aktivitas |
| Ringkasan Akademik | IPK, IPS per semester, progres SKS |
| Biodata | Data Pribadi, Ajukan Perubahan Data, Ganti Password |
| Keuangan | Tagihan & Pembayaran, Konfirmasi Pembayaran, Cicilan & Keringanan |
| Perkuliahan | Jadwal Kuliah, Isi KRS, Kalender Akademik, E-Learning, Cuti Akademik |
| Nilai | Kartu Hasil Studi, Transkrip Nilai, Kartu Ujian |
| Layanan | Pengajuan Surat, Lacak Status Surat |
| Pengumuman | Pengumuman akademik, kampus, dan agenda |
| Notifikasi | Pemberitahuan (ada di menu nama pengguna) |

### 4.2 Membayar tagihan

1. Buka **Keuangan → Tagihan & Pembayaran**.
2. Klik **Bayar** pada tagihan atau termin cicilan.
3. Pilih salah satu cara:
   - **Virtual Account / QRIS:** buat kode pembayaran, bayar dengan jumlah yang sama persis sebelum kode kedaluwarsa. Status menjadi Lunas otomatis.
   - **Transfer manual:** transfer ke rekening resmi kampus, lalu kirim bukti (lihat 4.3).
4. Setelah lunas, klik **Unduh** untuk mengambil kuitansi.

> Bila halaman bayar menampilkan **Mode sandbox**, pembayaran online masih uji coba. Jangan mengirim uang ke nomor VA atau QRIS tersebut.

### 4.3 Konfirmasi pembayaran manual

1. Buka **Keuangan → Konfirmasi Pembayaran**.
2. Periksa **Rekening Tujuan** sebelum transfer.
3. Pilih tagihan, isi data transfer, unggah bukti (JPG, PNG, atau PDF, maksimal **2 MB**), lalu kirim.
4. Pantau **Riwayat Konfirmasi**. Verifikasi biasanya kurang dari 1 hari kerja. Bila ditolak, baca alasannya lalu kirim ulang.

### 4.4 Cicilan, keringanan, atau dispensasi

1. Buka **Keuangan → Cicilan & Keringanan**.
2. Pilih jenis pengajuan dan tagihan, isi alasan, lampirkan dokumen pendukung bila ada.
3. Pantau status di **Riwayat Pengajuan**.

Cicilan hanya untuk tagihan yang belum dibayar sama sekali.

### 4.5 Mengisi KRS

KRS dapat diisi bila:

- status akademik **aktif**;
- UKT lunas, memenuhi cicilan minimal, atau mendapat dispensasi;
- **Pengisian KRS** sedang dibuka (sesuai jadwal atau dibuka BAAK).

Langkah:

1. Buka **Perkuliahan → Isi KRS**.
2. Lihat **Batas SKS** (ditentukan dari IPS semester lalu).
3. Pilih kelas. Sistem menolak jadwal bentrok, prasyarat yang belum lulus, dan SKS berlebih.
4. Klik **Ajukan ke Dosen PA**.
5. Pantau statusnya:

| Status | Artinya |
| --- | --- |
| Draf | Belum diajukan |
| Menunggu Persetujuan PA | Tarik pengajuan bila ingin mengubah |
| Disetujui | KRS terkunci dan dapat dicetak; kelas muncul di jadwal dan E-Learning |
| Ditolak | Baca catatan PA, perbaiki, ajukan ulang selama periode masih dibuka |

### 4.5a Tambah/batal mata kuliah

KRS yang sudah disetujui hanya dapat diubah saat masa **Tambah/Batal KRS** dibuka BAAK.

1. Buka **Perkuliahan → Isi KRS**, centang mata kuliah yang ditambah dan hilangkan centang yang dibatalkan.
2. Klik **Ajukan Perubahan ke Kaprodi**.
3. Selama menunggu, KRS lama tetap berlaku dan pengajuan dapat ditarik.
4. Bila disetujui Kaprodi, KRS diperbarui. Bila ditolak, KRS lama tetap berlaku dan Anda dapat mengajukan lagi selama masa tambah/batal.

### 4.6 Nilai dan kartu ujian

- **KHS** dan **Transkrip Nilai** hanya menampilkan nilai yang sudah dipublikasikan BAAK.
- **Kartu Ujian** (UTS/UAS) tersedia setelah KRS disetujui. Bawa bersama KTM saat ujian.

### 4.7 Surat

1. Buka **Layanan → Pengajuan Surat**.
2. Pilih jenis surat (Keterangan Aktif Kuliah, Keterangan Tunjangan Orang Tua, atau Rekomendasi), isi keperluan, klik **Ajukan**.
3. Status: Diajukan → Diproses → Selesai atau Ditolak.
4. Bila **Selesai**, klik **Unduh PDF**.

### 4.8 Mengubah biodata

Buka **Biodata → Ajukan Perubahan Data**.

- **Nomor HP, alamat domisili, foto** (JPG/PNG, maksimal 1 MB): langsung tersimpan.
- **Data identitas** (nama, tanggal lahir, dan lainnya): ubah kolom yang salah, isi alasan, lampirkan KTP atau akta, lalu **Ajukan ke BAAK**. Berlaku setelah disetujui.

### 4.9 Cuti akademik

Buka **Perkuliahan → Cuti Akademik**, tulis alasan (minimal 20 karakter), lalu **Ajukan Cuti**. Selama cuti, KRS tidak dapat diisi dan tagihan mengikuti tarif cuti.

---

## 5. Panduan Dosen

| Menu | Kegunaan |
| --- | --- |
| Dashboard | KRS bimbingan yang menunggu, jadwal hari ini, kelas yang diampu |
| KRS | Meninjau dan menyetujui KRS mahasiswa bimbingan |
| Monitoring Perwalian | Memantau mahasiswa bimbingan |
| Nilai | Memasukkan nilai kelas yang diampu |
| Kelas & Jadwal | Melihat jadwal mengajar |
| Master Data | Hanya melihat |
| Buka E-Learning | Masuk ke kelas daring |

**Menyetujui KRS**

1. Buka **KRS**, lalu buka KRS mahasiswa.
2. Periksa mata kuliah dan riwayat IPS.
3. **Setujui** (catatan opsional) atau **tolak** (alasan wajib). Beberapa KRS dapat disetujui sekaligus lewat centang.

**Mengisi nilai**

- Cara utama: kirim nilai dari **E-Learning** (lihat bagian 11).
- Cara cadangan: **Nilai → pilih kelas → Input Nilai Akhir** selama periode input nilai dibuka, lalu ajukan untuk divalidasi Kaprodi.
- Sebelum divalidasi, Kaprodi dapat mengembalikan nilai untuk direvisi. Setelah divalidasi, nilai terkunci; koreksi setelah publikasi hanya oleh BAAK.

---

## 6. Panduan Kaprodi

Pindah ke peran **Kaprodi** lewat pengalih peran.

- **KRS:** memantau KRS di program studi. Pengisian awal disetujui Dosen PA (Kaprodi juga dapat menyetujui).
- **Perubahan KRS (tambah/batal):** hanya Kaprodi yang memutuskan. Buka **KRS**, lihat daftar *Perubahan KRS Menunggu Persetujuan*, klik **Tinjau**, periksa yang ditambah dan dibatalkan, lalu **Setujui** atau **Tolak** (alasan wajib).
- **Nilai:** buka kelas berstatus *Menunggu validasi*, lalu **validasi** atau kembalikan ke dosen dengan catatan revisi.
- **Dashboard Eksekutif:** ringkasan dan laporan.

---

## 7. Panduan BAAK

| Menu | Kegunaan |
| --- | --- |
| Master Data | Fakultas & prodi, kurikulum & mata kuliah, ruang, dosen, mahasiswa, skala nilai & batas SKS |
| Tahun & Kalender Akademik | Semester aktif, periode KRS dan input nilai, kalender |
| Kelas & Jadwal | Membuat kelas, jadwal, dosen, kuota, publikasi kelas |
| KRS | Memantau dan mengelola KRS |
| Nilai | Publikasi dan koreksi nilai |
| Status & Cuti Mahasiswa | Pengajuan cuti, perubahan data, ubah status |
| Layanan Surat | Memproses surat, mengatur jenis dan template |
| Kelola Pengumuman | Pengumuman bertarget dan terjadwal |
| Ekspor PDDikti | Berkas CSV format Neo Feeder |

**Urutan persiapan semester baru**

1. **Tahun & Kalender Akademik:** buat semester, jadikan aktif, atur periode KRS dan nilai.
2. **Master Data:** pastikan kurikulum, dosen, dan mahasiswa lengkap, termasuk **Dosen PA**. Data mahasiswa dan dosen dapat diimpor dari CSV.
3. **Kelas & Jadwal:** buat kelas, lalu **publikasikan** agar muncul di KRS dan E-Learning. Sistem mendeteksi jadwal bentrok.
4. Minta Admin Keuangan menerbitkan tagihan.

**Membuka dan menutup KRS:** di **Tahun & Kalender Akademik**, bagian **Buka / Tutup KRS**, klik **Buka Sekarang** (isi tanggal penutupan) atau **Tutup Sekarang**, untuk Pengisian KRS maupun Tambah/Batal. Periode juga dapat dijadwalkan lewat **Ubah**. Keduanya tidak boleh tumpang tindih.

**Impor mahasiswa (CSV)**, kolom: `nim, nama, prodi (kode), angkatan, semester, email_kampus, dosen_pa (NIDN), jenis_kelamin (L/P), no_hp`.

**Publikasi nilai:** buka **Nilai**, centang kelas yang sudah divalidasi, klik **Publikasikan**. Nilai terkunci dan tampil di KHS. Koreksi setelahnya wajib disertai alasan.

**Surat:** pengajuan *diajukan → diproses → terbit* (nomor dan QR verifikasi) atau *ditolak* dengan alasan.

---

## 8. Panduan Admin Keuangan

| Tab | Kegunaan |
| --- | --- |
| Rekap Pembayaran | Daftar tagihan dan pengelolaannya |
| Konfirmasi | Memeriksa bukti transfer |
| Cicilan & Keringanan | Memutuskan pengajuan mahasiswa |
| Terbitkan Tagihan | Membuat tagihan massal per semester |
| Tarif UKT | Golongan, tarif, jenis biaya |
| Rekonsiliasi | Mencocokkan laporan bank/gateway |
| Laporan | Laporan keuangan dan ekspor |

**Menerbitkan tagihan semester**

1. Pastikan **Tarif UKT** dan golongan mahasiswa sudah benar.
2. Buka **Terbitkan Tagihan**, pilih tahun akademik, jatuh tempo, dan komponen, lalu **Hitung**.
3. Periksa pratinjau dan draf.
4. Klik **Terbitkan**. Mahasiswa menerima notifikasi.

**Memeriksa bukti transfer:** buka **Konfirmasi**, cocokkan bukti dengan mutasi rekening. **Terima** (tagihan lunas, kuitansi terbit) atau **tolak** dengan alasan.

**Rekonsiliasi:** unggah CSV berkolom `order_id, amount, status`, lalu tindak lanjuti setiap selisih. Proses lunas hanya setelah dana benar-benar diterima.

Pengumuman dibuat lewat **Portal Staf** (tautan di bagian atas halaman).

---

## 9. Panduan Pimpinan

- **Dashboard Eksekutif:** ringkasan akademik dan keuangan, dengan ekspor.
- **Keringanan UKT:** menyetujui atau menolak pengajuan.
- **Kelola Pengumuman:** membuat pengumuman.
- **Master Data, Kelas & Jadwal, Pengguna, Audit Log:** hanya melihat.
- **E-Learning → Monitoring:** laporan aktivitas kelas.

---

## 10. Panduan Superadmin

| Menu | Kegunaan |
| --- | --- |
| Pengguna | Membuat akun staf, mengatur peran, reset password, menonaktifkan akun |
| Hak Akses Role | Mengatur izin tiap peran |
| Client SSO | Mendaftarkan aplikasi yang login lewat SIDIK |
| Log Integrasi | Memantau pengiriman data ke E-Learning |
| Audit Log | Riwayat aktivitas penting |
| Konfigurasi Institusi | Nama, logo, kontak, pejabat penandatangan, rekening, alamat E-Learning |

**Membuat akun staf:** **Pengguna →** isi username, email, nama, dan peran. Password sementara **hanya ditampilkan sekali**, sampaikan langsung kepada pemilik akun. Akun mahasiswa dan dosen dibuat dari Master Data.

**Menonaktifkan akun:** akses ke SIDIK dan E-Learning langsung dicabut.

**Sebelum dipakai pengguna sungguhan**

- [ ] Isi rekening tujuan transfer resmi.
- [ ] Isi nama dan NIP/NIDN pejabat penandatangan, serta kontak institusi.
- [ ] Periksa tarif UKT.
- [ ] Atur email (SMTP). Tanpa ini, tautan lupa password tidak terkirim.
- [ ] Atur WhatsApp bila ingin dipakai.
- [ ] Aktifkan payment gateway resmi (bawaan: mode uji coba).
- [ ] Daftarkan E-Learning di **Client SSO** dan isi alamatnya di **Konfigurasi Institusi**.
- [ ] Jadwalkan tugas otomatis dan backup harian (lihat `README.md`).
- [ ] Hapus atau ganti semua akun demo.

---

## 11. Panduan E-Learning

### Cara masuk

Dari SIDIK, klik **E-Learning** (mahasiswa) atau **Buka E-Learning** (dosen dan Kaprodi). Tidak ada pendaftaran atau password terpisah.

Kelas muncul otomatis dari kelas yang dipublikasikan BAAK. Peserta berasal dari KRS yang sudah disetujui.

| Peran SIDIK | Menu E-Learning |
| --- | --- |
| Mahasiswa | Beranda, Kelas Saya, Notifikasi |
| Dosen | ditambah Bank Soal |
| Kaprodi | ditambah Bank Soal dan Monitoring |
| Pimpinan | Beranda, Kelas Saya, Monitoring, Notifikasi |
| Superadmin (Admin E-Learning) | Beranda, Kelas Saya, Monitoring, Administrasi, Notifikasi |

BAAK dan Admin Keuangan tidak memiliki akses E-Learning, kecuali diberi peran lain di atas.

### Untuk Mahasiswa

1. Buka **Kelas Saya**, lalu pilih kelas.
2. **Materi:** buka per pertemuan, termasuk tautan Zoom atau Google Meet.
3. **Tugas:** unggah sebelum tenggat. Tipe dan ukuran berkas mengikuti ketentuan tugas; pengumpulan terlambat ditandai atau ditolak.
4. **Kuis/Ujian:** waktu dihitung server dan jawaban tersimpan otomatis. UAS dapat mensyaratkan presensi minimal.
5. **Presensi:** masukkan kode atau pindai QR dari dosen sebelum kedaluwarsa.
6. **Forum:** berdiskusi per kelas atau pertemuan.
7. **Nilai:** lihat nilai komponen. Nilai resmi hanya yang tampil di KHS SIDIK.

### Untuk Dosen

1. Buka kelas, atur tiap pertemuan (topik, tanggal, tautan daring), lalu **Tambah materi**.
2. Buat soal di **Bank Soal**, lalu **Buat Kuis / Ujian**. Soal esai dinilai manual.
3. **Buat Tugas**, beri nilai dan umpan balik.
4. Catat presensi manual atau tampilkan kode/QR.
5. Di tab **Nilai**, atur bobot komponen (total harus 100%).
6. Periksa rekap, lalu **Kirim Nilai ke SIDIK**. Dapat dikirim ulang selama belum divalidasi. Setelah dipublikasikan, nilai terkunci.

---

## 12. Cek keaslian dokumen

KRS, KHS, transkrip, kartu ujian, kuitansi, dan surat memiliki kode verifikasi dan QR. Pindai QR atau buka `/verifikasi/<kode>`. Halaman ini dapat dibuka tanpa login.

---

## 13. Kendala umum

| Kendala | Solusi |
| --- | --- |
| CAPTCHA selalu salah | Perhatikan huruf besar/kecil, muat ulang kode |
| Akun terkunci | Tunggu 15 menit, atau minta Superadmin mereset password |
| Akun tidak aktif | Hubungi BAAK |
| "Data mahasiswa belum tersedia" | Hubungi BAAK untuk menautkan akun |
| KRS terkunci | Cek tagihan, status akademik, dan periode KRS |
| Nilai belum muncul | Nilai belum dipublikasikan BAAK |
| Kartu ujian tidak tersedia | KRS belum disetujui Dosen PA |
| Kelas tidak muncul di E-Learning | Pastikan KRS disetujui, tunggu sinkronisasi, lalu hubungi admin |
| Halaman menampilkan akses ditolak (403) | Peran Anda tidak berhak; periksa pengalih peran |
| Halaman "Coming Soon" | Fitur belum tersedia: Chat Online, Pusat Download, KKN, Bimbingan TA, Sidang Proposal/Skripsi, Cetak KTM, Akun Email IAIS, Unduh Dokumen |

**Bantuan:** akun dan data akademik → BAAK. Pembayaran → Bagian Keuangan. Gangguan teknis → Tim TI.

---

## Lampiran: akun demo (khusus uji coba)

> **Hapus lampiran ini sebelum panduan dibagikan kepada pengguna.** Akun berikut hanya ada bila data demo diimpor. Semua memakai password `password123`.

| Peran | Username | Keterangan |
| --- | --- | --- |
| Mahasiswa | `0102523025` | Semester 5, KRS disetujui, ada riwayat nilai |
| Mahasiswa | `0102523026` | Semester 3, belum KRS, UKT dicicil |
| Mahasiswa | `0102523027` | KRS menunggu persetujuan PA |
| Mahasiswa | `0102523028` | Mahasiswa baru, KRS terkunci karena tagihan |
| Dosen + Kaprodi SI | `0412345678` | Dosen PA dan pengampu |
| Dosen | `0415058801` | Pengampu SI |
| Dosen + Kaprodi PAI | `0401078503` | Pengampu PAI |
| BAAK | `baak` | |
| Admin Keuangan | `keuangan` | |
| Pimpinan | `pimpinan` | |
| Superadmin | `superadmin` | |

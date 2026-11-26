-- =====================================================================
-- SIDIK — skema + data master + data demo
-- Gabungan dari: database/schema.sql, database/data-master.sql, database/data-demo.sql, database/data-demo-akademik.sql
-- Berisi akun demo (password123); JANGAN dipakai di server produksi.
-- PERINGATAN: impor berkas ini MENGHAPUS lalu membuat ulang tabel di database sidik_db.
--
-- Impor lewat phpMyAdmin (tab Import) atau terminal:
--   /Applications/XAMPP/xamppfiles/bin/mysql -uroot -h127.0.0.1 < sidik_db.sql
-- =====================================================================

SET NAMES utf8mb4;
CREATE DATABASE IF NOT EXISTS `sidik_db` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `sidik_db`;

-- >>>>>>>>>> database/schema.sql

-- =====================================================================
-- SIDIK — Sistem Informasi Akademik IAI Sukabumi
-- 1/3 Skema tabel (tanpa data)
--
-- Urutan import: schema.sql → data-master.sql → (opsional) data-demo.sql
-- Lewat terminal: npm run db:setup  (lalu npm run db:demo untuk data contoh)
-- Lewat phpMyAdmin: buat/pilih database sidik_db, lalu Import ketiga berkas berurutan.
-- PERINGATAN: berkas ini menghapus lalu membuat ulang seluruh tabel SIDIK.
-- =====================================================================

SET time_zone = '+07:00';
SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS krs_perubahan_detail, krs_perubahan, pengajuan_perubahan_data, pddikti_ekspor, pengajuan_cuti, riwayat_status_mahasiswa, pengajuan_surat, jenis_surat, rekonsiliasi_selisih, rekonsiliasi, callback_log, pembayaran_online, pengajuan_keringanan, pengingat_terkirim, notifikasi_keluar, tagihan_komponen, tarif_ukt, jenis_biaya, golongan_ukt, rekap_presensi, nilai_batch, oauth_token, oauth_code, oauth_client, oauth_kunci, dokumen_verifikasi, integration_event, menu, fitur, pengaturan, konfirmasi_pembayaran, tagihan_termin, tagihan, aktivitas, notifikasi, pengumuman,
  kategori_pengumuman, jadwal_kuliah, nilai, krs_detail, krs, jadwal_kelas, kelas, agenda_akademik, tahun_akademik, ruang,
  prasyarat_mk, mata_kuliah, kurikulum, skala_nilai, aturan_sks, dokumen_mahasiswa, orang_tua_wali, mahasiswa, dosen,
  prodi, fakultas, reset_password, izin_role, user_role, audit_log, sessions, users;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------
-- Konfigurasi aplikasi (dikelola lewat database, bukan di kode)
-- ---------------------------------------------------------------------
CREATE TABLE pengaturan (
  kunci       VARCHAR(60)  PRIMARY KEY,
  nilai       TEXT         NOT NULL,
  keterangan  VARCHAR(255) NULL
) ENGINE=InnoDB;

-- Setiap fitur portal. status 'tersedia' → tautan menuju `rute`;
-- status 'segera' → tautan otomatis menuju halaman Coming Soon /coming-soon/{slug}.
-- Mengaktifkan fitur di sprint berikutnya cukup dengan mengubah status & rute.
CREATE TABLE fitur (
  slug            VARCHAR(60)  PRIMARY KEY,
  nama            VARCHAR(120) NOT NULL,
  deskripsi       VARCHAR(255) NOT NULL,
  status          ENUM('tersedia','segera') NOT NULL DEFAULT 'segera',
  rute            VARCHAR(120) NULL COMMENT 'Wajib diisi bila status tersedia',
  rencana_sprint  TINYINT UNSIGNED NULL
) ENGINE=InnoDB;

-- Semua menu & tombol aksi portal. Item induk sidebar (punya submenu) tidak memiliki fitur_slug.
CREATE TABLE menu (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  grup        ENUM('menu_atas','sidebar','menu_pengguna','aksi_dashboard','aksi_cepat','aksi_biodata','aksi_keuangan') NOT NULL,
  parent_id   INT UNSIGNED NULL,
  label       VARCHAR(80)  NOT NULL,
  ikon        VARCHAR(40)  NULL COMMENT 'Nama ikon lucide, mis. House, Wallet',
  fitur_slug  VARCHAR(60)  NULL,
  varian      ENUM('primary','outline','plain','soft') NULL COMMENT 'Gaya tombol untuk grup aksi_*',
  urutan      SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  aktif       TINYINT(1) NOT NULL DEFAULT 1,
  INDEX idx_menu_grup (grup, aktif, urutan),
  CONSTRAINT fk_menu_parent FOREIGN KEY (parent_id)  REFERENCES menu(id) ON DELETE CASCADE,
  CONSTRAINT fk_menu_fitur  FOREIGN KEY (fitur_slug) REFERENCES fitur(slug) ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Pengguna & autentikasi
-- ---------------------------------------------------------------------
CREATE TABLE users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username      VARCHAR(50)  NOT NULL UNIQUE COMMENT 'NIM / NIDN',
  email         VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role          ENUM('mahasiswa','dosen','kaprodi','baak','keuangan','pimpinan','superadmin') NOT NULL DEFAULT 'mahasiswa' COMMENT 'Role utama (dipakai saat login)',
  nama          VARCHAR(120) NULL COMMENT 'Nama tampilan akun staf yang tidak punya profil mahasiswa/dosen',
  status        ENUM('aktif','nonaktif') NOT NULL DEFAULT 'aktif',
  gagal_login   TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Percobaan gagal berturut-turut (FR-POR-13)',
  terkunci_sampai DATETIME NULL,
  password_diubah_at DATETIME NULL,
  last_login    DATETIME NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Role tambahan (FR-ADM-02): satu pengguna dapat memiliki beberapa role dan berpindah role aktif.
-- Role utama di users.role selalu dianggap dimiliki; baris di sini menambah role lain.
CREATE TABLE user_role (
  user_id  INT UNSIGNED NOT NULL,
  role     ENUM('mahasiswa','dosen','kaprodi','baak','keuangan','pimpinan','superadmin') NOT NULL,
  PRIMARY KEY (user_id, role),
  CONSTRAINT fk_user_role_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Matriks hak akses per role, modul, dan aksi (PRD Bab 10). Dapat diubah Superadmin di /staf/pengguna/izin.
-- aksi: C=create, R=read, U=update, D=delete, A=approve/validasi.
CREATE TABLE izin_role (
  role   ENUM('mahasiswa','dosen','kaprodi','baak','keuangan','pimpinan','superadmin') NOT NULL,
  modul  VARCHAR(40) NOT NULL,
  aksi   ENUM('C','R','U','D','A') NOT NULL,
  PRIMARY KEY (role, modul, aksi)
) ENGINE=InnoDB;

-- Tautan reset password (FR-POR-09): token acak, disimpan sebagai hash, berlaku 30 menit, sekali pakai.
CREATE TABLE reset_password (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  token_hash  CHAR(64) NOT NULL UNIQUE,
  expires_at  DATETIME NOT NULL,
  used_at     DATETIME NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_reset_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE sessions (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  token_hash  CHAR(64)     NOT NULL UNIQUE COMMENT 'SHA-256 dari token cookie',
  expires_at  DATETIME     NOT NULL,
  ip_address  VARCHAR(45)  NULL,
  user_agent  VARCHAR(255) NULL,
  peran_aktif ENUM('mahasiswa','dosen','kaprodi','baak','keuangan','pimpinan','superadmin') NULL COMMENT 'Role aktif yang dipilih; NULL = role utama',
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_sessions_user (user_id),
  INDEX idx_sessions_expires (expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE audit_log (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NULL,
  aksi        VARCHAR(50)  NOT NULL COMMENT 'login_sukses, login_gagal, logout, tagihan_*, master_*, krs_*, nilai_*, ...',
  keterangan  VARCHAR(255) NULL,
  data_lama   TEXT NULL COMMENT 'JSON data sebelum perubahan (FR-ADM-03)',
  data_baru   TEXT NULL COMMENT 'JSON data sesudah perubahan',
  ip_address  VARCHAR(45)  NULL,
  user_agent  VARCHAR(255) NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_user (user_id),
  INDEX idx_audit_aksi (aksi, created_at),
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Struktur akademik
-- ---------------------------------------------------------------------
-- Data master yang sudah dipakai tidak dihapus, hanya dinonaktifkan (aktif = 0).
CREATE TABLE fakultas (
  id    INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kode  VARCHAR(10)  NOT NULL UNIQUE,
  nama  VARCHAR(120) NOT NULL,
  aktif TINYINT(1)   NOT NULL DEFAULT 1
) ENGINE=InnoDB;

CREATE TABLE prodi (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  fakultas_id INT UNSIGNED NOT NULL,
  kode        VARCHAR(10)  NOT NULL UNIQUE,
  nama        VARCHAR(120) NOT NULL,
  jenjang     VARCHAR(5)   NOT NULL DEFAULT 'S1',
  akreditasi  VARCHAR(20)  NULL,
  kaprodi_id  INT UNSIGNED NULL COMMENT 'Dosen yang menjabat Kaprodi (lingkup validasi nilai & monitoring)',
  aktif       TINYINT(1)   NOT NULL DEFAULT 1,
  CONSTRAINT fk_prodi_fakultas FOREIGN KEY (fakultas_id) REFERENCES fakultas(id)
) ENGINE=InnoDB;

CREATE TABLE dosen (
  id        INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id   INT UNSIGNED NULL UNIQUE,
  nidn      VARCHAR(20)  NOT NULL UNIQUE,
  nama      VARCHAR(120) NOT NULL COMMENT 'Nama lengkap dengan gelar',
  prodi_id  INT UNSIGNED NULL,
  jabatan   VARCHAR(60)  NULL,
  email     VARCHAR(120) NULL,
  no_hp     VARCHAR(20)  NULL,
  aktif     TINYINT(1)   NOT NULL DEFAULT 1,
  CONSTRAINT fk_dosen_user  FOREIGN KEY (user_id)  REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_dosen_prodi FOREIGN KEY (prodi_id) REFERENCES prodi(id)
) ENGINE=InnoDB;

CREATE TABLE mahasiswa (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id          INT UNSIGNED NOT NULL UNIQUE,
  nim              VARCHAR(20)  NOT NULL UNIQUE,
  nama             VARCHAR(120) NOT NULL,
  prodi_id         INT UNSIGNED NOT NULL,
  angkatan         YEAR         NOT NULL,
  semester         TINYINT UNSIGNED NOT NULL DEFAULT 1,
  dosen_pa_id      INT UNSIGNED NULL,
  status_akademik  ENUM('aktif','cuti','nonaktif','lulus','keluar') NOT NULL DEFAULT 'aktif',
  boleh_krs        TINYINT(1)   NOT NULL DEFAULT 0 COMMENT 'Akses KRS (BR-SD-02): otomatis dari status bayar, atau manual Admin Keuangan',
  golongan_ukt_id  INT UNSIGNED NULL COMMENT 'Golongan UKT (FR-KEU-02)',
  dispensasi_krs   TINYINT(1)   NOT NULL DEFAULT 0 COMMENT 'Dispensasi: KRS dibuka walau belum bayar (keputusan keuangan/keringanan)',
  tempat_lahir     VARCHAR(60)  NULL,
  tanggal_lahir    DATE         NULL,
  jenis_kelamin    ENUM('L','P') NULL,
  agama            VARCHAR(20)  NULL,
  kewarganegaraan  VARCHAR(60)  NULL,
  golongan_darah   VARCHAR(3)   NULL,
  no_hp            VARCHAR(20)  NULL,
  email_kampus     VARCHAR(120) NULL,
  alamat_ktp       VARCHAR(255) NULL,
  alamat_domisili  VARCHAR(255) NULL,
  foto             VARCHAR(255) NULL COMMENT 'URL foto (path /public atau /api/foto/<id>)',
  foto_berkas      VARCHAR(80)  NULL COMMENT 'Berkas foto unggahan di storage',
  total_sks        SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Cache: SKS lulus dari nilai terpublikasi',
  ipk              DECIMAL(3,2) NULL COMMENT 'Cache: dihitung ulang setiap publikasi nilai',
  nilai_tilawah    VARCHAR(5)   NULL,
  CONSTRAINT fk_mhs_user  FOREIGN KEY (user_id)     REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_mhs_prodi FOREIGN KEY (prodi_id)    REFERENCES prodi(id),
  CONSTRAINT fk_mhs_pa    FOREIGN KEY (dosen_pa_id) REFERENCES dosen(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE orang_tua_wali (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  mahasiswa_id    INT UNSIGNED NOT NULL UNIQUE,
  nama_ayah       VARCHAR(120) NULL,
  nama_ibu        VARCHAR(120) NULL,
  pekerjaan       VARCHAR(80)  NULL,
  kontak_darurat  VARCHAR(20)  NULL,
  CONSTRAINT fk_ortu_mhs FOREIGN KEY (mahasiswa_id) REFERENCES mahasiswa(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE dokumen_mahasiswa (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  mahasiswa_id  INT UNSIGNED NOT NULL,
  jenis         VARCHAR(60)  NOT NULL,
  ukuran_kb     INT UNSIGNED NULL,
  status        ENUM('terverifikasi','pending','belum_ada') NOT NULL DEFAULT 'belum_ada',
  file_path     VARCHAR(255) NULL,
  urutan        TINYINT UNSIGNED NOT NULL DEFAULT 0,
  CONSTRAINT fk_dok_mhs FOREIGN KEY (mahasiswa_id) REFERENCES mahasiswa(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- SIAKAD: kurikulum, mata kuliah, tahun akademik, kelas & jadwal, KRS, nilai
-- ---------------------------------------------------------------------
CREATE TABLE kurikulum (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  prodi_id     INT UNSIGNED NOT NULL,
  kode         VARCHAR(20)  NOT NULL UNIQUE,
  nama         VARCHAR(120) NOT NULL,
  angkatan_mulai YEAR       NOT NULL COMMENT 'Berlaku untuk angkatan ini dan sesudahnya sampai ada kurikulum lebih baru',
  aktif        TINYINT(1)   NOT NULL DEFAULT 1,
  CONSTRAINT fk_kurikulum_prodi FOREIGN KEY (prodi_id) REFERENCES prodi(id)
) ENGINE=InnoDB;

CREATE TABLE mata_kuliah (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kurikulum_id  INT UNSIGNED NOT NULL,
  kode          VARCHAR(15)  NOT NULL,
  nama          VARCHAR(120) NOT NULL,
  sks           TINYINT UNSIGNED NOT NULL,
  semester      TINYINT UNSIGNED NOT NULL COMMENT 'Semester paket (1–8)',
  jenis         ENUM('wajib','pilihan') NOT NULL DEFAULT 'wajib',
  aktif         TINYINT(1)   NOT NULL DEFAULT 1,
  UNIQUE KEY uq_mk_kurikulum (kurikulum_id, kode),
  CONSTRAINT fk_mk_kurikulum FOREIGN KEY (kurikulum_id) REFERENCES kurikulum(id)
) ENGINE=InnoDB;

-- BR-SD-04: mata kuliah prasyarat harus lulus minimal nilai_min.
CREATE TABLE prasyarat_mk (
  mk_id            INT UNSIGNED NOT NULL,
  prasyarat_mk_id  INT UNSIGNED NOT NULL,
  nilai_min        VARCHAR(2)   NOT NULL DEFAULT 'D',
  PRIMARY KEY (mk_id, prasyarat_mk_id),
  CONSTRAINT fk_pra_mk  FOREIGN KEY (mk_id)           REFERENCES mata_kuliah(id) ON DELETE CASCADE,
  CONSTRAINT fk_pra_req FOREIGN KEY (prasyarat_mk_id) REFERENCES mata_kuliah(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- FR-AK-14: konversi nilai angka → huruf & bobot (dapat dikonfigurasi BAAK).
CREATE TABLE skala_nilai (
  huruf      VARCHAR(2)   PRIMARY KEY,
  bobot      DECIMAL(3,2) NOT NULL,
  min_angka  DECIMAL(5,2) NOT NULL COMMENT 'Batas bawah inklusif',
  lulus      TINYINT(1)   NOT NULL DEFAULT 1
) ENGINE=InnoDB;

-- BR-SD-03: batas SKS berdasarkan IPS semester sebelumnya.
CREATE TABLE aturan_sks (
  ips_min   DECIMAL(3,2) PRIMARY KEY,
  maks_sks  TINYINT UNSIGNED NOT NULL
) ENGINE=InnoDB;

CREATE TABLE ruang (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kode       VARCHAR(20)  NOT NULL UNIQUE,
  nama       VARCHAR(80)  NOT NULL,
  kapasitas  SMALLINT UNSIGNED NOT NULL DEFAULT 40,
  aktif      TINYINT(1)   NOT NULL DEFAULT 1
) ENGINE=InnoDB;

-- FR-AK-04: hanya satu semester aktif. Periode menentukan kapan KRS/nilai dapat diisi.
CREATE TABLE tahun_akademik (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kode              CHAR(5)      NOT NULL UNIQUE COMMENT 'mis. 20261 = 2026/2027 Ganjil',
  tahun             VARCHAR(9)   NOT NULL COMMENT 'mis. 2026/2027',
  periode           ENUM('Ganjil','Genap') NOT NULL,
  aktif             TINYINT(1)   NOT NULL DEFAULT 0,
  krs_mulai         DATE NULL,
  krs_selesai       DATE NULL,
  perubahan_mulai   DATE NULL COMMENT 'Masa tambah/batal KRS (FR-AK-09)',
  perubahan_selesai DATE NULL,
  kuliah_mulai      DATE NULL,
  kuliah_selesai    DATE NULL,
  uts_mulai         DATE NULL,
  uts_selesai       DATE NULL,
  uas_mulai         DATE NULL,
  uas_selesai       DATE NULL,
  nilai_mulai       DATE NULL,
  nilai_selesai     DATE NULL
) ENGINE=InnoDB;

-- Kegiatan tambahan pada kalender akademik (libur, wisuda, dsb.).
CREATE TABLE agenda_akademik (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tahun_akademik_id  INT UNSIGNED NOT NULL,
  judul              VARCHAR(120) NOT NULL,
  mulai              DATE NOT NULL,
  selesai            DATE NOT NULL,
  jenis              ENUM('kegiatan','libur','ujian','administrasi') NOT NULL DEFAULT 'kegiatan',
  CONSTRAINT fk_agenda_ta FOREIGN KEY (tahun_akademik_id) REFERENCES tahun_akademik(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Kelas perkuliahan yang ditawarkan pada satu tahun akademik (dikirim ke E-Learning saat dipublikasi).
CREATE TABLE kelas (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tahun_akademik_id  INT UNSIGNED NOT NULL,
  mk_id              INT UNSIGNED NOT NULL,
  nama               VARCHAR(10)  NOT NULL DEFAULT 'A',
  dosen_id           INT UNSIGNED NULL,
  kuota              SMALLINT UNSIGNED NOT NULL DEFAULT 40,
  terisi             SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Kursi terpakai oleh KRS diajukan/disetujui',
  dipublikasi        TINYINT(1)   NOT NULL DEFAULT 0,
  updated_at         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_kelas (tahun_akademik_id, mk_id, nama),
  CONSTRAINT fk_kelas_ta    FOREIGN KEY (tahun_akademik_id) REFERENCES tahun_akademik(id),
  CONSTRAINT fk_kelas_mk    FOREIGN KEY (mk_id)             REFERENCES mata_kuliah(id),
  CONSTRAINT fk_kelas_dosen FOREIGN KEY (dosen_id)          REFERENCES dosen(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE jadwal_kelas (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kelas_id     INT UNSIGNED NOT NULL,
  hari         TINYINT UNSIGNED NOT NULL COMMENT '1=Senin ... 7=Minggu',
  jam_mulai    TIME NOT NULL,
  jam_selesai  TIME NOT NULL,
  ruang_id     INT UNSIGNED NULL,
  INDEX idx_jadwal_hari (hari, jam_mulai),
  CONSTRAINT fk_jadwal_kelas FOREIGN KEY (kelas_id) REFERENCES kelas(id) ON DELETE CASCADE,
  CONSTRAINT fk_jadwal_ruang FOREIGN KEY (ruang_id) REFERENCES ruang(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- BR-SD-01: satu KRS per mahasiswa per tahun akademik.
CREATE TABLE krs (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  mahasiswa_id       INT UNSIGNED NOT NULL,
  tahun_akademik_id  INT UNSIGNED NOT NULL,
  semester_ke        TINYINT UNSIGNED NOT NULL,
  status             ENUM('draf','diajukan','disetujui','ditolak') NOT NULL DEFAULT 'draf',
  maks_sks           TINYINT UNSIGNED NOT NULL,
  ips_acuan          DECIMAL(3,2) NULL COMMENT 'IPS semester sebelumnya yang menentukan maks_sks',
  catatan_pa         VARCHAR(255) NULL,
  diajukan_at        DATETIME NULL,
  diproses_at        DATETIME NULL,
  diproses_oleh      INT UNSIGNED NULL,
  UNIQUE KEY uq_krs (mahasiswa_id, tahun_akademik_id),
  CONSTRAINT fk_krs_mhs FOREIGN KEY (mahasiswa_id)      REFERENCES mahasiswa(id) ON DELETE CASCADE,
  CONSTRAINT fk_krs_ta  FOREIGN KEY (tahun_akademik_id) REFERENCES tahun_akademik(id),
  CONSTRAINT fk_krs_pa  FOREIGN KEY (diproses_oleh)     REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE krs_detail (
  id        INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  krs_id    INT UNSIGNED NOT NULL,
  kelas_id  INT UNSIGNED NOT NULL,
  UNIQUE KEY uq_krs_kelas (krs_id, kelas_id),
  CONSTRAINT fk_krsd_krs   FOREIGN KEY (krs_id)   REFERENCES krs(id) ON DELETE CASCADE,
  CONSTRAINT fk_krsd_kelas FOREIGN KEY (kelas_id) REFERENCES kelas(id)
) ENGINE=InnoDB;

-- KRS yang sudah disetujui tidak diubah sampai Kaprodi menyetujui usulan perubahannya.
CREATE TABLE krs_perubahan (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  krs_id         INT UNSIGNED NOT NULL,
  status         ENUM('diajukan','disetujui','ditolak','ditarik') NOT NULL DEFAULT 'diajukan',
  catatan        VARCHAR(255) NULL COMMENT 'Catatan keputusan Kaprodi',
  diajukan_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  diproses_at    DATETIME     NULL,
  diproses_oleh  INT UNSIGNED NULL,
  KEY idx_krsp (krs_id, status),
  CONSTRAINT fk_krsp_krs  FOREIGN KEY (krs_id)        REFERENCES krs(id) ON DELETE CASCADE,
  CONSTRAINT fk_krsp_user FOREIGN KEY (diproses_oleh) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Daftar kelas yang diusulkan (isi KRS setelah perubahan, bukan hanya selisihnya).
CREATE TABLE krs_perubahan_detail (
  perubahan_id  INT UNSIGNED NOT NULL,
  kelas_id      INT UNSIGNED NOT NULL,
  PRIMARY KEY (perubahan_id, kelas_id),
  CONSTRAINT fk_krspd_p     FOREIGN KEY (perubahan_id) REFERENCES krs_perubahan(id) ON DELETE CASCADE,
  CONSTRAINT fk_krspd_kelas FOREIGN KEY (kelas_id)     REFERENCES kelas(id)
) ENGINE=InnoDB;

-- Nilai resmi per mata kuliah (BR-SD-06/07). Hanya status 'dipublikasi' yang tampil di KHS dan dihitung IPK.
CREATE TABLE nilai (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  krs_detail_id   INT UNSIGNED NOT NULL UNIQUE,
  nilai_angka     DECIMAL(5,2) NULL,
  nilai_huruf     VARCHAR(2)   NULL,
  bobot           DECIMAL(3,2) NULL,
  status          ENUM('draf','diajukan','divalidasi','dipublikasi') NOT NULL DEFAULT 'draf',
  sumber          ENUM('manual','elearning','migrasi') NOT NULL DEFAULT 'manual',
  diinput_oleh    INT UNSIGNED NULL,
  divalidasi_oleh INT UNSIGNED NULL,
  dipublikasi_at  DATETIME NULL,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_nilai_krsd FOREIGN KEY (krs_detail_id)   REFERENCES krs_detail(id) ON DELETE CASCADE,
  CONSTRAINT fk_nilai_inp  FOREIGN KEY (diinput_oleh)    REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_nilai_val  FOREIGN KEY (divalidasi_oleh) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Informasi: pengumuman, notifikasi, aktivitas
-- ---------------------------------------------------------------------
CREATE TABLE kategori_pengumuman (
  id      INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kode    VARCHAR(30)  NOT NULL UNIQUE COMMENT 'Dipakai di URL filter, mis. akademik',
  nama    VARCHAR(80)  NOT NULL,
  urutan  SMALLINT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE pengumuman (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  judul         VARCHAR(160) NOT NULL,
  ringkasan     VARCHAR(255) NOT NULL,
  isi           TEXT         NOT NULL,
  kategori_id   INT UNSIGNED NOT NULL,
  target        ENUM('semua','mahasiswa','dosen','staf') NOT NULL DEFAULT 'semua' COMMENT 'Target role (FR-LAY-03)',
  target_prodi_id INT UNSIGNED NULL COMMENT 'Hanya mahasiswa prodi ini (NULL = semua prodi)',
  target_angkatan YEAR         NULL COMMENT 'Hanya mahasiswa angkatan ini (NULL = semua angkatan)',
  penulis       VARCHAR(80)  NOT NULL,
  lampiran      VARCHAR(255) NULL COMMENT 'URL lampiran (mis. tautan dokumen resmi)',
  tanggal_acara DATETIME     NULL COMMENT 'Diisi untuk kategori agenda',
  published_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Jadwal tayang; tidak tampil sebelum waktu ini',
  dibuat_oleh   INT UNSIGNED NULL,
  INDEX idx_pengumuman_pub (published_at),
  CONSTRAINT fk_pengumuman_kategori FOREIGN KEY (kategori_id) REFERENCES kategori_pengumuman(id),
  CONSTRAINT fk_pengumuman_prodi    FOREIGN KEY (target_prodi_id) REFERENCES prodi(id) ON DELETE SET NULL,
  CONSTRAINT fk_pengumuman_pembuat  FOREIGN KEY (dibuat_oleh) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE notifikasi (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  judul       VARCHAR(160) NOT NULL,
  pesan       VARCHAR(255) NOT NULL,
  tipe        ENUM('peringatan','dokumen','jadwal','info') NOT NULL DEFAULT 'info',
  tautan      VARCHAR(255) NULL,
  dibaca_at   DATETIME NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notif_user (user_id, dibaca_at),
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE aktivitas (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  judul       VARCHAR(160) NOT NULL,
  ikon        ENUM('edit','unduh','bayar','info') NOT NULL DEFAULT 'info',
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_aktivitas_user (user_id, created_at),
  CONSTRAINT fk_aktivitas_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Keuangan
-- Tagihan tanpa termin dibayar sekaligus; tagihan dengan termin dicicil per bulan.
-- Kolom dibayar/status/tanggal_bayar tagihan bercicilan dihitung ulang dari tagihan_termin.
-- ---------------------------------------------------------------------
CREATE TABLE tagihan (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  no_tagihan        VARCHAR(30)  NOT NULL UNIQUE,
  mahasiswa_id      INT UNSIGNED NOT NULL,
  semester_ke       TINYINT UNSIGNED NOT NULL,
  periode           ENUM('Ganjil','Genap') NOT NULL,
  tahun_akademik    VARCHAR(9)   NOT NULL COMMENT 'mis. 2026/2027',
  jenis_pembayaran  VARCHAR(80)  NOT NULL,
  jumlah            DECIMAL(12,0) NOT NULL,
  dibayar           DECIMAL(12,0) NOT NULL DEFAULT 0,
  status            ENUM('lunas','belum_lunas','cicilan') NOT NULL DEFAULT 'belum_lunas',
  jatuh_tempo       DATE NOT NULL,
  tanggal_bayar     DATETIME NULL,
  metode_bayar      VARCHAR(40) NULL,
  no_kuitansi       VARCHAR(30) NULL UNIQUE,
  tahun_akademik_id INT UNSIGNED NULL,
  status_terbit     ENUM('draf','terbit','batal') NOT NULL DEFAULT 'terbit' COMMENT 'SD-S4-02: draf dapat dikoreksi, terbit hanya dibatalkan dengan alasan',
  alasan_batal      VARCHAR(255) NULL,
  diterbitkan_at    DATETIME NULL,
  -- Satu tagihan aktif per mahasiswa per semester; tagihan batal tidak menghalangi penerbitan ulang.
  kunci_aktif       TINYINT AS (IF(status_terbit = 'batal', NULL, 1)) STORED,
  UNIQUE KEY uq_tagihan_semester (mahasiswa_id, semester_ke, kunci_aktif),
  CONSTRAINT fk_tagihan_mhs FOREIGN KEY (mahasiswa_id) REFERENCES mahasiswa(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Cicilan per bulan (FR-KEU-08). Jumlah seluruh termin = tagihan.jumlah.
-- Status termin hanya diubah oleh Admin Keuangan (verifikasi manual, BR-SD-08).
CREATE TABLE tagihan_termin (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tagihan_id         INT UNSIGNED NOT NULL,
  termin_ke          TINYINT UNSIGNED NOT NULL,
  jumlah             DECIMAL(12,0) NOT NULL,
  jatuh_tempo        DATE NOT NULL COMMENT 'Bulan cicilan diambil dari tanggal ini',
  status             ENUM('belum_bayar','lunas') NOT NULL DEFAULT 'belum_bayar',
  tanggal_bayar      DATETIME NULL,
  metode_bayar       VARCHAR(40) NULL,
  no_kuitansi        VARCHAR(30) NULL UNIQUE,
  diverifikasi_oleh  INT UNSIGNED NULL,
  diverifikasi_at    DATETIME NULL,
  catatan            VARCHAR(255) NULL COMMENT 'Catatan verifikasi atau alasan koreksi terakhir',
  UNIQUE KEY uq_termin (tagihan_id, termin_ke),
  CONSTRAINT fk_termin_tagihan     FOREIGN KEY (tagihan_id)        REFERENCES tagihan(id) ON DELETE CASCADE,
  CONSTRAINT fk_termin_verifikator FOREIGN KEY (diverifikasi_oleh) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Konfirmasi pembayaran manual dari mahasiswa (FR-KEU-07): bukti transfer per tagihan bayar sekaligus
-- (termin_id NULL) atau per termin cicilan. Admin Keuangan menerima (tagihan/termin langsung di-ACC lunas)
-- atau menolak dengan alasan. Berkas bukti disimpan di luar folder public (lihat BUKTI_BAYAR_DIR).
CREATE TABLE konfirmasi_pembayaran (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tagihan_id        INT UNSIGNED NOT NULL,
  termin_id         INT UNSIGNED NULL,
  jumlah            DECIMAL(12,0) NOT NULL COMMENT 'Nominal tagihan/termin saat konfirmasi dikirim',
  tanggal_transfer  DATE         NOT NULL,
  metode_bayar      VARCHAR(40)  NOT NULL,
  bank_pengirim     VARCHAR(60)  NOT NULL,
  nama_pengirim     VARCHAR(120) NOT NULL,
  catatan           VARCHAR(255) NULL,
  berkas            VARCHAR(80)  NOT NULL COMMENT 'Nama berkas acak di BUKTI_BAYAR_DIR',
  berkas_tipe       VARCHAR(40)  NOT NULL,
  berkas_nama_asli  VARCHAR(160) NOT NULL,
  status            ENUM('menunggu','diterima','ditolak') NOT NULL DEFAULT 'menunggu',
  alasan_tolak      VARCHAR(255) NULL,
  diproses_oleh     INT UNSIGNED NULL,
  diproses_at       DATETIME     NULL,
  created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_konfirmasi_status (status, created_at),
  INDEX idx_konfirmasi_tagihan (tagihan_id, status),
  CONSTRAINT fk_konfirmasi_tagihan  FOREIGN KEY (tagihan_id)    REFERENCES tagihan(id) ON DELETE CASCADE,
  CONSTRAINT fk_konfirmasi_termin   FOREIGN KEY (termin_id)     REFERENCES tagihan_termin(id) ON DELETE CASCADE,
  CONSTRAINT fk_konfirmasi_pemroses FOREIGN KEY (diproses_oleh) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Integrasi E-Learning (FR-API-04/06): antrean event webhook keluar beserta retry.
-- ---------------------------------------------------------------------
CREATE TABLE integration_event (
  id               BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tipe             VARCHAR(40)  NOT NULL COMMENT 'kelas.dipublikasi, krs.disetujui, krs.diubah, nilai.dipublikasi, user.dinonaktifkan',
  payload          TEXT         NOT NULL COMMENT 'JSON',
  status           ENUM('menunggu','terkirim','gagal') NOT NULL DEFAULT 'menunggu',
  percobaan        TINYINT UNSIGNED NOT NULL DEFAULT 0,
  kirim_berikutnya DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  pesan_error      VARCHAR(255) NULL,
  created_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  terkirim_at      DATETIME     NULL,
  INDEX idx_event_antre (status, kirim_berikutnya)
) ENGINE=InnoDB;

-- Kode verifikasi dokumen resmi (transkrip, KHS, KRS, kuitansi) yang dapat dicek publik lewat /verifikasi/<kode>.
CREATE TABLE dokumen_verifikasi (
  kode         CHAR(12)     PRIMARY KEY,
  jenis        VARCHAR(30)  NOT NULL,
  pemilik      VARCHAR(160) NOT NULL COMMENT 'Nama & NIM pemilik dokumen',
  ringkasan    TEXT         NOT NULL COMMENT 'JSON isi pokok dokumen saat diterbitkan',
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- SSO Identity Provider OAuth2/OIDC (FR-SSO-01..05) & autentikasi service-to-service (FR-API-05)
-- ---------------------------------------------------------------------
CREATE TABLE oauth_client (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  client_id      VARCHAR(60)  NOT NULL UNIQUE,
  nama           VARCHAR(120) NOT NULL,
  secret_hash    CHAR(64)     NULL COMMENT 'SHA-256 client secret (client confidential / service)',
  redirect_uris  TEXT         NOT NULL COMMENT 'Satu URI per baris (wajib cocok persis)',
  post_logout_uris TEXT       NULL COMMENT 'URI tujuan setelah single logout',
  backchannel_logout_uri VARCHAR(255) NULL COMMENT 'Dipanggil saat pengguna logout di SIDIK (FR-SSO-04)',
  scope          VARCHAR(255) NOT NULL DEFAULT 'openid profile email role',
  service_scope  VARCHAR(255) NULL COMMENT 'Scope client_credentials, mis. kelas:read peserta:read nilai:write',
  webhook_url    VARCHAR(255) NULL COMMENT 'Tujuan webhook event integrasi (FR-API-04)',
  aktif          TINYINT(1)   NOT NULL DEFAULT 1,
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE oauth_code (
  code_hash       CHAR(64)     PRIMARY KEY,
  client_id       VARCHAR(60)  NOT NULL,
  user_id         INT UNSIGNED NOT NULL,
  session_id      INT UNSIGNED NULL,
  redirect_uri    VARCHAR(255) NOT NULL,
  scope           VARCHAR(255) NOT NULL,
  code_challenge  VARCHAR(128) NOT NULL COMMENT 'PKCE S256',
  nonce           VARCHAR(255) NULL,
  expires_at      DATETIME     NOT NULL,
  used_at         DATETIME     NULL,
  CONSTRAINT fk_code_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE oauth_token (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  token_hash  CHAR(64)     NOT NULL UNIQUE,
  jenis       ENUM('access','refresh') NOT NULL,
  client_id   VARCHAR(60)  NOT NULL,
  user_id     INT UNSIGNED NULL COMMENT 'NULL untuk token service (client_credentials)',
  session_id  INT UNSIGNED NULL COMMENT 'Session SIDIK asal (single logout)',
  scope       VARCHAR(255) NOT NULL,
  expires_at  DATETIME     NOT NULL,
  dicabut_at  DATETIME     NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_token_user (user_id),
  CONSTRAINT fk_token_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Kunci RSA penanda tangan ID token (RS256); dibuat otomatis saat pertama dibutuhkan.
CREATE TABLE oauth_kunci (
  kid          VARCHAR(40) PRIMARY KEY,
  private_pem  TEXT        NOT NULL,
  public_jwk   TEXT        NOT NULL,
  aktif        TINYINT(1)  NOT NULL DEFAULT 1,
  created_at   DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Batch nilai akhir dari E-Learning (FR-API-03, UC-SD-16). idempotency_key mencegah batch ganda.
CREATE TABLE nilai_batch (
  id               BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  client_id        VARCHAR(60)  NOT NULL,
  idempotency_key  VARCHAR(100) NOT NULL,
  kelas_id         INT UNSIGNED NOT NULL,
  status           ENUM('diterima','ditolak') NOT NULL,
  jumlah           SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  respons          TEXT         NOT NULL COMMENT 'JSON balasan yang dikirim ulang bila key sama dipakai lagi',
  created_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_batch (client_id, idempotency_key),
  INDEX idx_batch_kelas (kelas_id)
) ENGINE=InnoDB;

-- Rekap presensi per mahasiswa per kelas dari E-Learning (opsional, untuk syarat ujian/laporan).
CREATE TABLE rekap_presensi (
  krs_detail_id  INT UNSIGNED PRIMARY KEY,
  hadir          SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  total          SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_presensi_krsd FOREIGN KEY (krs_detail_id) REFERENCES krs_detail(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Keuangan Sprint 4: golongan & tarif UKT, jenis biaya, komponen tagihan (FR-KEU-01..04)
-- ---------------------------------------------------------------------
CREATE TABLE golongan_ukt (
  id     INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kode   VARCHAR(10)  NOT NULL UNIQUE,
  nama   VARCHAR(80)  NOT NULL,
  aktif  TINYINT(1)   NOT NULL DEFAULT 1
) ENGINE=InnoDB;

-- Riwayat tarif: baris tidak diubah; tarif berlaku = baris terbaru per (prodi, angkatan, golongan).
CREATE TABLE tarif_ukt (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  prodi_id       INT UNSIGNED NOT NULL,
  angkatan       YEAR         NOT NULL,
  golongan_id    INT UNSIGNED NOT NULL,
  nominal        DECIMAL(12,0) NOT NULL,
  berlaku_sejak  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  dibuat_oleh    INT UNSIGNED NULL,
  INDEX idx_tarif (prodi_id, angkatan, golongan_id, berlaku_sejak),
  CONSTRAINT fk_tarif_prodi    FOREIGN KEY (prodi_id)    REFERENCES prodi(id),
  CONSTRAINT fk_tarif_golongan FOREIGN KEY (golongan_id) REFERENCES golongan_ukt(id)
) ENGINE=InnoDB;

-- Biaya selain UKT (KKN, PPL, wisuda, her-registrasi) yang dapat ditambahkan sebagai komponen tagihan (FR-KEU-03).
CREATE TABLE jenis_biaya (
  id        INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kode      VARCHAR(20)  NOT NULL UNIQUE,
  nama      VARCHAR(80)  NOT NULL,
  nominal   DECIMAL(12,0) NOT NULL,
  semester  TINYINT UNSIGNED NULL COMMENT 'Hanya untuk mahasiswa semester ini (NULL = semua)',
  aktif     TINYINT(1)   NOT NULL DEFAULT 1
) ENGINE=InnoDB;

CREATE TABLE tagihan_komponen (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tagihan_id  INT UNSIGNED NOT NULL,
  nama        VARCHAR(80)  NOT NULL,
  jumlah      DECIMAL(12,0) NOT NULL,
  CONSTRAINT fk_komponen_tagihan FOREIGN KEY (tagihan_id) REFERENCES tagihan(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Notifikasi keluar via email/WhatsApp (FR-LAY-05) dan jejak pengingat tagihan H-7/H-3/H-1 (FR-KEU-12).
CREATE TABLE notifikasi_keluar (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id      INT UNSIGNED NULL,
  kanal        ENUM('email','whatsapp') NOT NULL,
  tujuan       VARCHAR(120) NOT NULL,
  subjek       VARCHAR(160) NOT NULL,
  pesan        TEXT         NOT NULL,
  status       ENUM('menunggu','terkirim','gagal','dilewati') NOT NULL DEFAULT 'menunggu',
  percobaan    TINYINT UNSIGNED NOT NULL DEFAULT 0,
  pesan_error  VARCHAR(255) NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  terkirim_at  DATETIME NULL,
  INDEX idx_keluar_status (status, id)
) ENGINE=InnoDB;

CREATE TABLE pengingat_terkirim (
  kunci       VARCHAR(60) PRIMARY KEY COMMENT 'mis. termin-12-H3 / tagihan-8-H7',
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Pengajuan cicilan/keringanan/dispensasi oleh mahasiswa (FR-KEU-08/09, SD-S4-08).
CREATE TABLE pengajuan_keringanan (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tagihan_id         INT UNSIGNED NOT NULL,
  jenis              ENUM('cicilan','keringanan','dispensasi') NOT NULL,
  alasan             TEXT         NOT NULL,
  jumlah_termin      TINYINT UNSIGNED NULL COMMENT 'Diminta (cicilan)',
  nominal_diminta    DECIMAL(12,0) NULL COMMENT 'Diminta (keringanan)',
  berkas             VARCHAR(80)  NULL,
  berkas_tipe        VARCHAR(40)  NULL,
  berkas_nama_asli   VARCHAR(160) NULL,
  status             ENUM('diajukan','disetujui','ditolak') NOT NULL DEFAULT 'diajukan',
  catatan_keputusan  VARCHAR(255) NULL,
  nominal_baru       DECIMAL(12,0) NULL COMMENT 'Hasil keputusan keringanan',
  diproses_oleh      INT UNSIGNED NULL,
  diproses_at        DATETIME NULL,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_keringanan_status (status),
  CONSTRAINT fk_keringanan_tagihan FOREIGN KEY (tagihan_id) REFERENCES tagihan(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Pembayaran online VA/QRIS (FR-KEU-05) dan log callback payment gateway (FR-KEU-06, BR-SD-09).
CREATE TABLE pembayaran_online (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id     VARCHAR(50)  NOT NULL UNIQUE,
  tagihan_id   INT UNSIGNED NOT NULL,
  termin_id    INT UNSIGNED NULL,
  provider     VARCHAR(20)  NOT NULL,
  metode       ENUM('va','qris') NOT NULL,
  bank         VARCHAR(20)  NULL,
  nomor_va     VARCHAR(40)  NULL,
  qris_string  TEXT         NULL,
  jumlah       DECIMAL(12,0) NOT NULL,
  status       ENUM('menunggu','lunas','kedaluwarsa','batal') NOT NULL DEFAULT 'menunggu',
  expires_at   DATETIME     NOT NULL,
  paid_at      DATETIME     NULL,
  ref_gateway  VARCHAR(80)  NULL,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_bayar_tagihan (tagihan_id, status),
  CONSTRAINT fk_bayar_tagihan FOREIGN KEY (tagihan_id) REFERENCES tagihan(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE callback_log (
  id               BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  provider         VARCHAR(20)  NOT NULL,
  order_id         VARCHAR(50)  NULL,
  ref_gateway      VARCHAR(80)  NULL,
  payload          TEXT         NOT NULL,
  signature_valid  TINYINT(1)   NOT NULL,
  hasil            VARCHAR(255) NOT NULL,
  ip_address       VARCHAR(45)  NULL,
  diterima_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_callback_order (order_id)
) ENGINE=InnoDB;

-- Rekonsiliasi settlement payment gateway/bank (FR-KEU-13).
CREATE TABLE rekonsiliasi (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nama_berkas     VARCHAR(160) NOT NULL,
  jumlah_baris    INT UNSIGNED NOT NULL,
  cocok           INT UNSIGNED NOT NULL,
  selisih         INT UNSIGNED NOT NULL,
  total_settlement DECIMAL(14,0) NOT NULL,
  dibuat_oleh     INT UNSIGNED NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE rekonsiliasi_selisih (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  rekonsiliasi_id   INT UNSIGNED NULL,
  order_id          VARCHAR(50)  NOT NULL,
  jenis             ENUM('tidak_tercatat','tidak_ada_di_settlement','nominal_beda','order_tidak_dikenal') NOT NULL,
  jumlah_settlement DECIMAL(12,0) NULL,
  jumlah_sistem     DECIMAL(12,0) NULL,
  status            ENUM('terbuka','selesai') NOT NULL DEFAULT 'terbuka',
  catatan           VARCHAR(255) NULL,
  diselesaikan_oleh INT UNSIGNED NULL,
  diselesaikan_at   DATETIME NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_selisih_status (status),
  CONSTRAINT fk_selisih_rekon FOREIGN KEY (rekonsiliasi_id) REFERENCES rekonsiliasi(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Layanan surat mahasiswa (FR-LAY-06/07). Template memakai penanda {{nama}}, {{nim}}, {{prodi}}, {{fakultas}},
-- {{semester}}, {{tahun_akademik}}, {{angkatan}}, {{keperluan}}, {{tempat_lahir}}, {{tanggal_lahir}}, {{alamat}}.
CREATE TABLE jenis_surat (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kode             VARCHAR(20)  NOT NULL UNIQUE COMMENT 'Dipakai di nomor surat',
  nama             VARCHAR(120) NOT NULL,
  template         TEXT         NOT NULL,
  perlu_keperluan  TINYINT(1)   NOT NULL DEFAULT 1,
  aktif            TINYINT(1)   NOT NULL DEFAULT 1
) ENGINE=InnoDB;

CREATE TABLE pengajuan_surat (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  mahasiswa_id    INT UNSIGNED NOT NULL,
  jenis_surat_id  INT UNSIGNED NOT NULL,
  keperluan       VARCHAR(255) NULL,
  status          ENUM('diajukan','diproses','selesai','ditolak') NOT NULL DEFAULT 'diajukan',
  nomor_surat     VARCHAR(60)  NULL UNIQUE,
  isi_final       TEXT         NULL COMMENT 'Isi surat setelah template diisi, dibekukan saat terbit',
  catatan         VARCHAR(255) NULL,
  diproses_oleh   INT UNSIGNED NULL,
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  selesai_at      DATETIME     NULL,
  CONSTRAINT fk_surat_mhs   FOREIGN KEY (mahasiswa_id)   REFERENCES mahasiswa(id) ON DELETE CASCADE,
  CONSTRAINT fk_surat_jenis FOREIGN KEY (jenis_surat_id) REFERENCES jenis_surat(id)
) ENGINE=InnoDB;

-- Status mahasiswa & cuti akademik (FR-AK-18): setiap perubahan status tercatat dengan tanggal efektif.
CREATE TABLE riwayat_status_mahasiswa (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  mahasiswa_id     INT UNSIGNED NOT NULL,
  status_lama      VARCHAR(10)  NOT NULL,
  status_baru      VARCHAR(10)  NOT NULL,
  tanggal_efektif  DATE         NOT NULL,
  alasan           VARCHAR(255) NULL,
  oleh             INT UNSIGNED NULL,
  created_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_riwayat_status_mhs FOREIGN KEY (mahasiswa_id) REFERENCES mahasiswa(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE pengajuan_cuti (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  mahasiswa_id       INT UNSIGNED NOT NULL,
  tahun_akademik_id  INT UNSIGNED NOT NULL,
  alasan             TEXT         NOT NULL,
  status             ENUM('diajukan','disetujui','ditolak') NOT NULL DEFAULT 'diajukan',
  catatan            VARCHAR(255) NULL,
  diproses_oleh      INT UNSIGNED NULL,
  diproses_at        DATETIME     NULL,
  created_at         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_cuti_mhs FOREIGN KEY (mahasiswa_id) REFERENCES mahasiswa(id) ON DELETE CASCADE,
  CONSTRAINT fk_cuti_ta  FOREIGN KEY (tahun_akademik_id) REFERENCES tahun_akademik(id)
) ENGINE=InnoDB;

-- Log ekspor/sinkron PDDikti Neo Feeder (FR-AK-19): hasil & error per data.
CREATE TABLE pddikti_ekspor (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  jenis              VARCHAR(30)  NOT NULL,
  tahun_akademik_id  INT UNSIGNED NOT NULL,
  jumlah             INT UNSIGNED NOT NULL,
  jumlah_error       INT UNSIGNED NOT NULL,
  errors             TEXT         NULL COMMENT 'JSON [{baris, data, pesan}]',
  dibuat_oleh        INT UNSIGNED NULL,
  created_at         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Pengajuan perubahan data identitas mahasiswa (FR-POR-11): diverifikasi BAAK sebelum diterapkan.
CREATE TABLE pengajuan_perubahan_data (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  mahasiswa_id     INT UNSIGNED NOT NULL,
  data_baru        TEXT         NOT NULL COMMENT 'JSON kolom → nilai baru',
  data_lama        TEXT         NOT NULL COMMENT 'JSON nilai saat diajukan',
  alasan           VARCHAR(255) NOT NULL,
  berkas           VARCHAR(80)  NULL,
  berkas_tipe      VARCHAR(40)  NULL,
  berkas_nama_asli VARCHAR(160) NULL,
  status           ENUM('diajukan','disetujui','ditolak') NOT NULL DEFAULT 'diajukan',
  catatan          VARCHAR(255) NULL,
  diproses_oleh    INT UNSIGNED NULL,
  diproses_at      DATETIME     NULL,
  created_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ubahdata_mhs FOREIGN KEY (mahasiswa_id) REFERENCES mahasiswa(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- >>>>>>>>>> database/data-master.sql

-- =====================================================================
-- SIDIK — 2/3 Data master aplikasi (WAJIB)
-- Identitas institusi, teks portal, daftar fitur, menu, dan kategori pengumuman.
-- Seluruh nilai di sini dapat diubah langsung di database tanpa mengubah kode.
-- =====================================================================

SET time_zone = '+07:00';

INSERT INTO pengaturan (kunci, nilai, keterangan) VALUES
  ('nama_aplikasi',          'SIDIK', 'Nama singkat aplikasi'),
  ('judul_portal',           'Sistem Akademik', 'Judul di header portal'),
  ('deskripsi_aplikasi',     'Sistem Informasi Akademik Terpadu Institut Agama Islam Sukabumi', 'Deskripsi meta halaman'),
  ('nama_institusi',         'Institut Agama Islam Sukabumi', 'Nama resmi institusi'),
  ('singkatan_institusi',    'IAI Sukabumi', 'Nama singkat institusi'),
  ('logo',                   '/logo-iais.png', 'Path logo di folder public'),
  ('footer_teks',            'Sistem Akademik Terpadu', 'Teks footer halaman login (diikuti © tahun & nama institusi)'),
  ('login_subjudul',         'Portal Akademik Mahasiswa', 'Subjudul kartu login'),
  ('login_contoh_username',  'Contoh: 0102523025', 'Placeholder kolom NIM / Username'),
  ('login_tombol',           'Masuk ke StudentDesk', 'Label tombol login'),
  ('login_bantuan_lupa_password',
   'Bila email Anda belum terdaftar atau tautan tidak diterima, hubungi BAAK dengan membawa KTM.',
   'Teks bantuan di halaman Lupa Password'),
  ('alamat_institusi',       'Jl. Lio Balandongan Sirnagalih No. 74, Cikondang, Citamiang, Kota Sukabumi, Jawa Barat', 'Alamat pada kop dokumen resmi'),
  ('kota_institusi',         'Sukabumi', 'Kota penandatanganan dokumen'),
  ('kontak_institusi',       'Telp. (0266) 000000 · iais.ac.id', 'Kontak pada kop dokumen resmi'),
  ('pejabat_akademik_jabatan', 'Kepala BAAK', 'Jabatan penandatangan KRS, KHS, dan transkrip (FR-ADM-04)'),
  ('pejabat_akademik_nama',  '(Nama Kepala BAAK)', 'Nama penandatangan dokumen akademik'),
  ('pejabat_akademik_nip',   '-', 'NIP/NIDN penandatangan dokumen akademik'),
  ('password_min_panjang',   '8', 'Panjang minimal password baru (kombinasi huruf dan angka wajib)'),
  ('login_maks_gagal',       '5', 'Percobaan login gagal berturut-turut sebelum akun dikunci sementara (FR-POR-13)'),
  ('login_kunci_menit',      '15', 'Lama penguncian akun setelah gagal login berulang (menit)'),
  ('reset_password_menit',   '30', 'Masa berlaku tautan reset password (menit, FR-POR-09)'),
  ('elearning_url',          '', 'Alamat Sistem E-Learning (mis. https://elearning.iaisukabumi.ac.id); dibuka oleh menu E-Learning (FR-POR-15)'),
  ('sks_lulus_minimal',      '144', 'SKS minimal untuk lulus (progres di Ringkasan Akademik)'),
  ('krs_sks_paket_semester1', '20', 'Batas SKS mahasiswa semester 1 (mengikuti paket, BR-SD-03)'),
  ('unit_layanan_akun',      'BAAK', 'Unit yang dihubungi untuk masalah akun/data mahasiswa'),
  ('coming_soon_deskripsi',
   'Fitur ini sedang kami siapkan untuk sprint berikutnya agar pengalaman pengguna tetap stabil dan terarah.',
   'Deskripsi umum pada halaman Coming Soon'),
  ('coming_soon_catatan',    'Sudah tersedia: KRS, Jadwal, KHS & Transkrip, Tagihan & Konfirmasi Pembayaran', 'Catatan di bagian bawah halaman Coming Soon'),
  ('kuitansi_penerbit',      'Bagian Keuangan', 'Unit penerbit kuitansi'),
  ('kuitansi_catatan',       'Kuitansi ini diterbitkan secara elektronik oleh SIDIK dan sah tanpa tanda tangan.', 'Catatan kaki kuitansi'),
  ('ukt_tarif_cuti_persen',  '25', 'Tagihan mahasiswa cuti = persen dari UKT golongannya (SD-S4-02)'),
  ('krs_minimal_termin_lunas', '1', 'Jumlah termin cicilan lunas minimal agar KRS terbuka otomatis (BR-SD-02, FR-KEU-08)'),
  ('denda_aktif',            '0', 'Denda keterlambatan (FR-KEU-15) — nonaktif sampai ada keputusan pimpinan/yayasan'),
  ('cicilan_maks_termin',    '6', 'Jumlah termin maksimal saat Admin Keuangan memecah tagihan menjadi cicilan bulanan (FR-KEU-08)'),
  ('metode_bayar_manual',    'Transfer Manual,Tunai di Loket Keuangan,Virtual Account', 'Pilihan metode bayar saat verifikasi manual, dipisah koma'),
  ('konfirmasi_metode_bayar', 'Transfer Manual,Setor Tunai via Bank', 'Pilihan metode bayar saat mahasiswa mengirim konfirmasi pembayaran, dipisah koma'),
  ('konfirmasi_rekening_tujuan',
   'Rekening resmi kampus belum diatur. Hubungi Bagian Keuangan sebelum melakukan transfer.',
   'Rekening tujuan transfer yang ditampilkan di halaman Konfirmasi Pembayaran (satu rekening per baris)'),
  ('konfirmasi_maks_berkas_mb', '2', 'Ukuran maksimal berkas bukti transfer (MB). Jangan melebihi batas serverActions.bodySizeLimit di next.config.ts'),
  ('sesi_durasi_jam',        '8', 'Masa berlaku session tanpa "Ingat Saya" (jam)'),
  ('sesi_ingat_saya_hari',   '30', 'Masa berlaku session dengan "Ingat Saya" (hari)');

INSERT INTO fitur (slug, nama, deskripsi, status, rute, rencana_sprint) VALUES
  -- Fitur yang sudah tersedia di Sprint 1
  ('dashboard',   'Dashboard', 'Ringkasan identitas, agenda, pengumuman, dan aktivitas mahasiswa.', 'tersedia', '/dashboard', 1),
  ('biodata',     'Biodata Mahasiswa', 'Data pribadi, akademik, kontak, orang tua/wali, dan dokumen.', 'tersedia', '/biodata', 1),
  ('keuangan',    'Tagihan & Pembayaran', 'Rincian tagihan per semester dan riwayat pembayaran.', 'tersedia', '/keuangan', 1),
  ('pengumuman',  'Pengumuman & Informasi', 'Pengumuman akademik, informasi kampus, dan agenda kegiatan.', 'tersedia', '/pengumuman', 1),
  -- Fitur Coming Soon
  ('ringkasan-akademik',    'Ringkasan Akademik', 'Rekap IPK, IPS per semester, dan progres SKS menuju kelulusan.', 'tersedia', '/akademik/ringkasan', 2),
  ('ajukan-perubahan-data', 'Ajukan Perubahan Data', 'Ubah kontak & foto, serta ajukan perubahan data identitas yang diverifikasi oleh BAAK.', 'tersedia', '/biodata/ubah', 3),
  ('ganti-password',        'Ganti Password', 'Mengganti password akun dengan validasi password lama dan kebijakan kekuatan password.', 'tersedia', '/akun/password', 2),
  ('konfirmasi-pembayaran', 'Konfirmasi Pembayaran Manual', 'Unggah bukti transfer untuk diverifikasi Admin Keuangan.', 'tersedia', '/keuangan/konfirmasi', 4),
  ('keringanan-ukt',        'Cicilan & Keringanan UKT', 'Pengajuan cicilan atau keringanan UKT beserta dokumen pendukung.', 'tersedia', '/keuangan/keringanan', 4),
  ('jadwal-kuliah',         'Jadwal Kuliah', 'Jadwal perkuliahan mingguan berdasarkan KRS yang disetujui.', 'tersedia', '/akademik/jadwal', 2),
  ('jadwal-kuliah-prodi',   'Jadwal Kuliah Prodi', 'Jadwal seluruh kelas yang ditawarkan program studi pada semester berjalan.', 'tersedia', '/akademik/jadwal-prodi', 2),
  ('isi-krs',               'Isi KRS', 'Pengisian Kartu Rencana Studi online dengan validasi prasyarat, bentrok jadwal, dan batas SKS.', 'tersedia', '/akademik/krs', 2),
  ('kalender-akademik',     'Kalender Akademik', 'Kalender kegiatan akademik: periode KRS, perkuliahan, ujian, dan libur.', 'tersedia', '/akademik/kalender', 2),
  ('e-learning',            'E-Learning', 'Mata kuliah, materi, tugas, kuis/ujian, dan nilai pembelajaran. Nantinya dibuka langsung ke Sistem E-Learning tanpa login ulang (SSO).', 'tersedia', '/elearning', 3),
  ('nilai',                 'Nilai', 'Nilai resmi per mata kuliah yang telah divalidasi dan dipublikasikan.', 'tersedia', '/akademik/khs', 2),
  ('khs',                   'Kartu Hasil Studi (KHS)', 'Hasil studi per semester beserta IPS dan IPK.', 'tersedia', '/akademik/khs', 2),
  ('transkrip',             'Transkrip Nilai', 'Transkrip akademik kumulatif seluruh mata kuliah yang telah ditempuh.', 'tersedia', '/akademik/transkrip', 2),
  ('permintaan-surat',      'Permintaan Surat', 'Pengajuan surat keterangan aktif kuliah, rekomendasi, dan surat administrasi lainnya.', 'tersedia', '/layanan/surat', 4),
  ('lacak-surat',           'Lacak Status Surat', 'Memantau status pengajuan surat hingga siap diunduh.', 'tersedia', '/layanan/surat', 4),
  ('chat-online',           'Chat Online', 'Layanan percakapan langsung dengan bagian akademik dan keuangan.', 'segera', NULL, NULL),
  ('pusat-download',        'Pusat Download', 'Kumpulan formulir, panduan, dan dokumen resmi kampus.', 'segera', NULL, NULL),
  ('kkn',                   'KKN', 'Pendaftaran dan informasi Kuliah Kerja Nyata.', 'segera', NULL, NULL),
  ('bimbingan-ta',          'Bimbingan TA', 'Catatan dan jadwal bimbingan tugas akhir bersama dosen pembimbing.', 'segera', NULL, NULL),
  ('sidang-proposal',       'Pendaftaran Sidang Proposal', 'Pendaftaran seminar/sidang proposal tugas akhir.', 'segera', NULL, NULL),
  ('sidang-skripsi',        'Pendaftaran Sidang Skripsi', 'Pendaftaran sidang akhir skripsi/tugas akhir.', 'segera', NULL, NULL),
  ('cetak-ktm',             'Pengajuan Cetak KTM', 'Pengajuan pencetakan Kartu Tanda Mahasiswa baru atau pengganti.', 'segera', NULL, NULL),
  ('email-iais',            'Akun Email IAIS', 'Aktivasi dan pengelolaan akun email kampus @iais.ac.id.', 'segera', NULL, NULL),
  ('unduh-dokumen',         'Unduh Dokumen', 'Unduh dokumen akademik seperti KRS, KHS, dan kartu ujian.', 'segera', NULL, 2),
  ('modul-dosen-admin',     'Modul Dosen & Admin', 'Dashboard dosen (agenda mengajar, persetujuan KRS, bimbingan) serta modul administrasi yang hadir bersama RBAC.', 'tersedia', '/staf', 2),
  ('cuti-akademik',         'Cuti Akademik', 'Pengajuan cuti akademik dengan persetujuan BAAK.', 'tersedia', '/akademik/cuti', 4),
  ('kartu-ujian',           'Kartu Ujian', 'Kartu ujian UTS/UAS dari KRS yang disetujui.', 'tersedia', '/akademik/kartu-ujian', 4),
  ('notifikasi',            'Notifikasi', 'Pusat notifikasi in-app dengan status dibaca/belum dibaca.', 'tersedia', '/notifikasi', 2);

-- Menu atas (bar ikon di bawah header)
INSERT INTO menu (id, grup, parent_id, label, ikon, fitur_slug, urutan) VALUES
  (1, 'menu_atas', NULL, 'Dashboard',           'SquareDot',     'dashboard',           1),
  (2, 'menu_atas', NULL, 'Nilai',               'Columns3',      'nilai',               2),
  (3, 'menu_atas', NULL, 'Permintaan Surat',    'Mail',          'permintaan-surat',    3),
  (4, 'menu_atas', NULL, 'Jadwal Kuliah Prodi', 'CalendarDays',  'jadwal-kuliah-prodi', 4),
  (5, 'menu_atas', NULL, 'Isi KRS',             'PencilLine',    'isi-krs',             5),
  (6, 'menu_atas', NULL, 'Chat Online',         'MessageSquare', 'chat-online',         6),
  (7, 'menu_atas', NULL, 'Pusat Download',      'Download',      'pusat-download',      7),
  (8, 'menu_atas', NULL, 'KKN',                 'Users',         'kkn',                 8),
  (9, 'menu_atas', NULL, 'Bimbingan TA',        'BookOpen',      'bimbingan-ta',        9);

-- Sidebar (item induk tanpa fitur_slug = grup submenu)
INSERT INTO menu (id, grup, parent_id, label, ikon, fitur_slug, urutan) VALUES
  (20, 'sidebar', NULL, 'Halaman Utama',        'House',         'dashboard',             1),
  (21, 'sidebar', NULL, 'Ringkasan Akademik',   'ChartColumn',   'ringkasan-akademik',    2),
  (22, 'sidebar', NULL, 'Biodata',              'UserRound',     NULL,                    3),
  (23, 'sidebar', 22,   'Data Pribadi',         NULL,            'biodata',               1),
  (24, 'sidebar', 22,   'Ajukan Perubahan Data', NULL,           'ajukan-perubahan-data', 2),
  (25, 'sidebar', 22,   'Ganti Password',       NULL,            'ganti-password',        3),
  (26, 'sidebar', NULL, 'Keuangan',             'Wallet',        NULL,                    4),
  (27, 'sidebar', 26,   'Tagihan & Pembayaran', NULL,            'keuangan',              1),
  (28, 'sidebar', 26,   'Konfirmasi Pembayaran', NULL,           'konfirmasi-pembayaran', 2),
  (29, 'sidebar', 26,   'Cicilan & Keringanan', NULL,            'keringanan-ukt',        3),
  (30, 'sidebar', NULL, 'Perkuliahan',          'GraduationCap', NULL,                    5),
  (31, 'sidebar', 30,   'Jadwal Kuliah',        NULL,            'jadwal-kuliah',         1),
  (32, 'sidebar', 30,   'Isi KRS',              NULL,            'isi-krs',               2),
  (33, 'sidebar', 30,   'Kalender Akademik',    NULL,            'kalender-akademik',     3),
  (34, 'sidebar', 30,   'E-Learning',           NULL,            'e-learning',            4),
  (45, 'sidebar', 30,   'Cuti Akademik',        NULL,            'cuti-akademik',         5),
  (35, 'sidebar', NULL, 'Nilai',                'ClipboardList', NULL,                    6),
  (36, 'sidebar', 35,   'Kartu Hasil Studi',    NULL,            'khs',                   1),
  (37, 'sidebar', 35,   'Transkrip Nilai',      NULL,            'transkrip',             2),
  (46, 'sidebar', 35,   'Kartu Ujian',          NULL,            'kartu-ujian',           3),
  (38, 'sidebar', NULL, 'Layanan',              'FileText',      NULL,                    7),
  (39, 'sidebar', 38,   'Pengajuan Surat',      NULL,            'permintaan-surat',      1),
  (40, 'sidebar', 38,   'Lacak Status Surat',   NULL,            'lacak-surat',           2),
  (41, 'sidebar', NULL, 'Pengumuman',           'Megaphone',     'pengumuman',            8),
  (42, 'sidebar', NULL, 'Pendaftaran Sidang',   'Presentation',  NULL,                    9),
  (43, 'sidebar', 42,   'Sidang Proposal',      NULL,            'sidang-proposal',       1),
  (44, 'sidebar', 42,   'Sidang Skripsi',       NULL,            'sidang-skripsi',        2);

-- Menu pengguna (dropdown nama di header) dan tombol aksi per halaman
INSERT INTO menu (grup, label, ikon, fitur_slug, varian, urutan) VALUES
  ('menu_pengguna',  'Profil Saya',                  'UserRound', 'biodata',               NULL,      1),
  ('menu_pengguna',  'Ganti Password',               'KeyRound',  'ganti-password',        NULL,      2),
  ('menu_pengguna',  'Notifikasi',                   'Bell',      'notifikasi',            NULL,      3),
  ('aksi_dashboard', 'Pengajuan Cetak KTM',          NULL,        'cetak-ktm',             'primary', 1),
  ('aksi_dashboard', 'Akun Email IAIS',              NULL,        'email-iais',            'plain',   2),
  ('aksi_cepat',     'Cetak KTM',                    NULL,        'cetak-ktm',             'soft',    1),
  ('aksi_cepat',     'Isi KRS',                      NULL,        'isi-krs',               'soft',    2),
  ('aksi_cepat',     'Buka Email',                   NULL,        'email-iais',            'soft',    3),
  ('aksi_cepat',     'Unduh Dokumen',                NULL,        'unduh-dokumen',         'soft',    4),
  ('aksi_cepat',     'Cek Tagihan',                  NULL,        'keuangan',              'soft',    5),
  ('aksi_cepat',     'Lihat Biodata',                NULL,        'biodata',               'soft',    6),
  ('aksi_cepat',     'E-Learning',                   NULL,        'e-learning',            'soft',    7),
  ('aksi_biodata',   'Ajukan Perubahan Data',        NULL,        'ajukan-perubahan-data', 'outline', 1),
  ('aksi_keuangan',  'Konfirmasi Pembayaran Manual', NULL,        'konfirmasi-pembayaran', 'primary', 1);

INSERT INTO kategori_pengumuman (id, kode, nama, urutan) VALUES
  (1, 'akademik', 'Akademik', 1),
  (2, 'kampus', 'Informasi Kampus', 2),
  (3, 'agenda', 'Agenda', 3);

-- Matriks hak akses awal sesuai PRD Bab 10 (C/R/U/D/A). "Sendiri"/"bimbingan"/"kelas ampu" dibatasi di kode.
-- Modul: profil, master, jadwal, krs, nilai, tagihan, keringanan, pengumuman, surat, laporan, pengguna.
INSERT INTO izin_role (role, modul, aksi) VALUES
  ('mahasiswa', 'profil', 'R'),
  ('mahasiswa', 'profil', 'U'),
  ('mahasiswa', 'jadwal', 'R'),
  ('mahasiswa', 'krs', 'C'),
  ('mahasiswa', 'krs', 'R'),
  ('mahasiswa', 'krs', 'U'),
  ('mahasiswa', 'nilai', 'R'),
  ('mahasiswa', 'tagihan', 'R'),
  ('mahasiswa', 'tagihan', 'C'),
  ('mahasiswa', 'keringanan', 'C'),
  ('mahasiswa', 'keringanan', 'R'),
  ('mahasiswa', 'pengumuman', 'R'),
  ('mahasiswa', 'surat', 'C'),
  ('mahasiswa', 'surat', 'R'),
  ('dosen', 'profil', 'R'),
  ('dosen', 'profil', 'U'),
  ('dosen', 'master', 'R'),
  ('dosen', 'jadwal', 'R'),
  ('dosen', 'krs', 'R'),
  ('dosen', 'krs', 'A'),
  ('dosen', 'nilai', 'C'),
  ('dosen', 'nilai', 'R'),
  ('dosen', 'nilai', 'U'),
  ('dosen', 'pengumuman', 'R'),
  ('kaprodi', 'profil', 'R'),
  ('kaprodi', 'profil', 'U'),
  ('kaprodi', 'master', 'R'),
  ('kaprodi', 'jadwal', 'R'),
  ('kaprodi', 'krs', 'R'),
  ('kaprodi', 'krs', 'A'),
  ('kaprodi', 'nilai', 'R'),
  ('kaprodi', 'nilai', 'A'),
  ('kaprodi', 'pengumuman', 'R'),
  ('kaprodi', 'laporan', 'R'),
  ('baak', 'profil', 'R'),
  ('baak', 'profil', 'U'),
  ('baak', 'master', 'C'),
  ('baak', 'master', 'R'),
  ('baak', 'master', 'U'),
  ('baak', 'master', 'D'),
  ('baak', 'jadwal', 'C'),
  ('baak', 'jadwal', 'R'),
  ('baak', 'jadwal', 'U'),
  ('baak', 'jadwal', 'D'),
  ('baak', 'krs', 'R'),
  ('baak', 'krs', 'U'),
  ('baak', 'nilai', 'C'),
  ('baak', 'nilai', 'R'),
  ('baak', 'nilai', 'U'),
  ('baak', 'nilai', 'A'),
  ('baak', 'tagihan', 'R'),
  ('baak', 'pengumuman', 'C'),
  ('baak', 'pengumuman', 'R'),
  ('baak', 'pengumuman', 'U'),
  ('baak', 'pengumuman', 'D'),
  ('baak', 'surat', 'R'),
  ('baak', 'surat', 'U'),
  ('baak', 'surat', 'A'),
  ('baak', 'laporan', 'R'),
  ('keuangan', 'profil', 'R'),
  ('keuangan', 'profil', 'U'),
  ('keuangan', 'master', 'R'),
  ('keuangan', 'krs', 'R'),
  ('keuangan', 'tagihan', 'C'),
  ('keuangan', 'tagihan', 'R'),
  ('keuangan', 'tagihan', 'U'),
  ('keuangan', 'tagihan', 'A'),
  ('keuangan', 'keringanan', 'R'),
  ('keuangan', 'keringanan', 'A'),
  ('keuangan', 'pengumuman', 'C'),
  ('keuangan', 'pengumuman', 'R'),
  ('keuangan', 'pengumuman', 'U'),
  ('keuangan', 'laporan', 'R'),
  ('pimpinan', 'profil', 'R'),
  ('pimpinan', 'master', 'R'),
  ('pimpinan', 'jadwal', 'R'),
  ('pimpinan', 'krs', 'R'),
  ('pimpinan', 'nilai', 'R'),
  ('pimpinan', 'tagihan', 'R'),
  ('pimpinan', 'keringanan', 'R'),
  ('pimpinan', 'keringanan', 'A'),
  ('pimpinan', 'pengumuman', 'C'),
  ('pimpinan', 'pengumuman', 'R'),
  ('pimpinan', 'laporan', 'R'),
  ('pimpinan', 'pengguna', 'R'),
  ('superadmin', 'profil', 'R'),
  ('superadmin', 'profil', 'U'),
  ('superadmin', 'master', 'C'),
  ('superadmin', 'master', 'R'),
  ('superadmin', 'master', 'U'),
  ('superadmin', 'master', 'D'),
  ('superadmin', 'jadwal', 'R'),
  ('superadmin', 'krs', 'R'),
  ('superadmin', 'nilai', 'R'),
  ('superadmin', 'tagihan', 'R'),
  ('superadmin', 'keringanan', 'R'),
  ('superadmin', 'pengumuman', 'C'),
  ('superadmin', 'pengumuman', 'R'),
  ('superadmin', 'pengumuman', 'U'),
  ('superadmin', 'pengumuman', 'D'),
  ('superadmin', 'surat', 'R'),
  ('superadmin', 'laporan', 'R'),
  ('superadmin', 'pengguna', 'C'),
  ('superadmin', 'pengguna', 'R'),
  ('superadmin', 'pengguna', 'U'),
  ('superadmin', 'pengguna', 'D');

-- Skala nilai (FR-AK-14) dan batas SKS per IPS (BR-SD-03); dapat diubah BAAK.
INSERT INTO skala_nilai (huruf, bobot, min_angka, lulus) VALUES
  ('A', 4.00, 85, 1), ('A-', 3.75, 80, 1), ('B+', 3.50, 75, 1), ('B', 3.00, 70, 1), ('B-', 2.75, 65, 1),
  ('C+', 2.50, 60, 1), ('C', 2.00, 55, 1), ('D', 1.00, 45, 1), ('E', 0.00, 0, 0);

INSERT INTO aturan_sks (ips_min, maks_sks) VALUES
  (3.00, 24), (2.50, 21), (2.00, 18), (0.00, 15);

INSERT INTO golongan_ukt (kode, nama) VALUES
  ('I', 'Golongan I'), ('II', 'Golongan II'), ('III', 'Golongan III'), ('IV', 'Golongan IV'), ('V', 'Golongan V');

INSERT INTO jenis_surat (kode, nama, template, perlu_keperluan) VALUES
  ('SKAK', 'Surat Keterangan Aktif Kuliah',
   'Yang bertanda tangan di bawah ini menerangkan bahwa:\n\nNama: {{nama}}\nNIM: {{nim}}\nTempat, tanggal lahir: {{tempat_lahir}}, {{tanggal_lahir}}\nProgram Studi: {{prodi}}\nFakultas: {{fakultas}}\n\nadalah benar mahasiswa aktif {{institusi}} pada semester {{semester}} tahun akademik {{tahun_akademik}}.\n\nSurat keterangan ini dibuat untuk keperluan {{keperluan}}.', 1),
  ('SKTOR', 'Surat Keterangan Kuliah (Tunjangan Orang Tua)',
   'Yang bertanda tangan di bawah ini menerangkan bahwa:\n\nNama: {{nama}}\nNIM: {{nim}}\nProgram Studi: {{prodi}}\nAngkatan: {{angkatan}}\n\nmasih terdaftar dan aktif mengikuti perkuliahan di {{institusi}} pada semester {{semester}} tahun akademik {{tahun_akademik}}. Surat ini diberikan untuk melengkapi persyaratan {{keperluan}}.', 1),
  ('SREK', 'Surat Rekomendasi',
   'Pimpinan {{institusi}} dengan ini memberikan rekomendasi kepada:\n\nNama: {{nama}}\nNIM: {{nim}}\nProgram Studi: {{prodi}}\nIPK: {{ipk}}\n\nuntuk mengikuti {{keperluan}}. Yang bersangkutan berkelakuan baik dan aktif dalam kegiatan akademik.', 1);

-- >>>>>>>>>> database/data-demo.sql

-- =====================================================================
-- SIDIK — 3/3 Data DEMO (opsional, hanya untuk uji coba)
-- Berisi mahasiswa, dosen, tagihan, pengumuman, dll. fiktif.
-- JANGAN diimport ke server produksi — ganti dengan data asli kampus.
--
-- Akun demo (password: password123):
--   Mahasiswa : 0102523025 (atau hasan.yusuf@iais.ac.id) — data lengkap
--   Mahasiswa : 0102523026 — data minim, UKT dicicil 6 bulan (cicilan Oktober menunggak)
--   Mahasiswa : 0102523027 — UKT dicicil 6 bulan (September & Oktober lunas)
--   Mahasiswa : 0102523028 — mahasiswa baru, tagihan bayar sekaligus belum lunas
--   Dosen     : 0412345678 — Dosen PA & pengampu SI, juga Kaprodi SI (pengalih role)
--   Dosen     : 0415058801 — pengampu SI
--   Dosen     : 0401078503 — pengampu PAI, juga Kaprodi PAI
--   Keuangan  : keuangan (atau keuangan@iais.ac.id) — Admin Keuangan: verifikasi/ACC pembayaran
--   BAAK      : baak — master data, kelas & jadwal, KRS, publikasi nilai, pengumuman
--   Pimpinan  : pimpinan — dashboard eksekutif
--   Superadmin: superadmin — pengguna, hak akses, audit log, konfigurasi
-- Data SIAKAD (kurikulum, kelas, KRS, nilai) ada di data-demo-akademik.sql.
-- =====================================================================

SET time_zone = '+07:00';

-- Hash bcrypt untuk "password123"
SET @pwd = '$2b$10$OVb/g3wNMhFvNzNTSVCzT.WlcFB22I38bBul7YCz7/wXN9bCZ38EC';

INSERT INTO fakultas (id, kode, nama) VALUES
  (1, 'FST', 'Fakultas Sains dan Teknologi'),
  (2, 'FTK', 'Fakultas Tarbiyah dan Keguruan');

INSERT INTO prodi (id, fakultas_id, kode, nama, jenjang, akreditasi, kaprodi_id) VALUES
  (1, 1, 'SI', 'Sistem Informasi', 'S1', 'Baik Sekali', 1),
  (2, 2, 'PAI', 'Pendidikan Agama Islam', 'S1', 'Unggul', 4);

INSERT INTO users (id, username, email, password_hash, role, nama) VALUES
  (1, '0102523025', 'hasan.yusuf@iais.ac.id', @pwd, 'mahasiswa', NULL),
  (2, '0412345678', 'ahmad.rahman@iais.ac.id', @pwd, 'dosen', NULL),
  (3, '0102523026', 'nabila.putri@iais.ac.id', @pwd, 'mahasiswa', NULL),
  (4, 'keuangan', 'keuangan@iais.ac.id', @pwd, 'keuangan', 'Rina Marlina, S.E.'),
  (5, '0102523027', 'rizki.ramadhan@iais.ac.id', @pwd, 'mahasiswa', NULL),
  (6, '0102523028', 'aisyah.nurhaliza@iais.ac.id', @pwd, 'mahasiswa', NULL),
  (7, 'baak', 'baak@iais.ac.id', @pwd, 'baak', 'Dra. Euis Sumiati'),
  (8, 'pimpinan', 'warek1@iais.ac.id', @pwd, 'pimpinan', 'Dr. H. Mulyana, M.Ag.'),
  (9, 'superadmin', 'ti@iais.ac.id', @pwd, 'superadmin', 'Tim TI IAI Sukabumi'),
  (10, '0415058801', 'siti.aminah@iais.ac.id', @pwd, 'dosen', NULL),
  (11, '0401078503', 'zainal.abidin@iais.ac.id', @pwd, 'dosen', NULL);

-- Role tambahan: Dosen yang menjabat Kaprodi dapat berpindah role aktif.
INSERT INTO user_role (user_id, role) VALUES
  (2, 'kaprodi'),
  (11, 'kaprodi');

INSERT INTO dosen (id, user_id, nidn, nama, prodi_id, jabatan, email) VALUES
  (1, 2,    '0412345678', 'Dr. Ahmad Rahman, M.Kom.', 1, 'Lektor Kepala', 'ahmad.rahman@iais.ac.id'),
  (2, 10,   '0415058801', 'Dr. Siti Aminah, M.T.', 1, 'Lektor', 'siti.aminah@iais.ac.id'),
  (3, NULL, '0420119002', 'M. Fadli, S.Kom., M.Kom.', 1, 'Asisten Ahli', NULL),
  (4, 11,   '0401078503', 'Ust. H. Zainal Abidin, Lc., M.Ag.', 2, 'Lektor', 'zainal.abidin@iais.ac.id'),
  (5, NULL, '0409128704', 'Dr. Hj. Nurul Hikmah, M.Pd.', 2, 'Lektor', NULL);

INSERT INTO mahasiswa (id, user_id, nim, nama, prodi_id, angkatan, semester, dosen_pa_id, boleh_krs,
  tempat_lahir, tanggal_lahir, jenis_kelamin, agama, kewarganegaraan, golongan_darah,
  no_hp, email_kampus, alamat_ktp, alamat_domisili, total_sks, ipk, nilai_tilawah) VALUES
  (1, 1, '0102523025', 'Hasan Yusuf Muizz', 1, 2024, 5, 1, 1,
   'Sukabumi', '2004-11-14', 'L', 'Islam', 'Warga Negara Indonesia (WNI)', 'O',
   '+62 812-3456-7890', 'hasan.yusuf@iais.ac.id',
   'Jl. R.A. Kosasih No. 45, Cikole, Sukabumi, Jawa Barat',
   'Kost Orange Room 102, Kebayoran Baru, Jakarta Selatan', 128, 3.48, NULL),
  -- Mahasiswa kedua sengaja berdata minim untuk menguji fallback data kosong
  (2, 3, '0102523026', 'Nabila Putri', 1, 2025, 3, 1, 1,
   NULL, NULL, 'P', NULL, NULL, NULL,
   NULL, 'nabila.putri@iais.ac.id', NULL, NULL, 0, NULL, NULL),
  (3, 5, '0102523027', 'Rizki Ramadhan', 2, 2025, 3, 4, 1,
   'Cianjur', '2006-03-02', 'L', 'Islam', 'Warga Negara Indonesia (WNI)', NULL,
   '+62 857-2211-3344', 'rizki.ramadhan@iais.ac.id', NULL, NULL, 40, 3.62, NULL),
  -- Mahasiswa baru belum boleh KRS karena tagihan belum lunas (BR-SD-02)
  (4, 6, '0102523028', 'Aisyah Nurhaliza', 1, 2026, 1, 2, 0,
   'Sukabumi', '2008-01-20', 'P', 'Islam', 'Warga Negara Indonesia (WNI)', NULL,
   '+62 878-5566-7788', 'aisyah.nurhaliza@iais.ac.id', NULL, NULL, 0, NULL, NULL);

INSERT INTO orang_tua_wali (mahasiswa_id, nama_ayah, nama_ibu, pekerjaan, kontak_darurat) VALUES
  (1, 'Ahmad Muizz', 'Siti Rahmawati', 'PNS / Guru', '+62 815-9988-7711');

INSERT INTO dokumen_mahasiswa (mahasiswa_id, jenis, ukuran_kb, status, urutan) VALUES
  (1, 'KTP', 1229, 'terverifikasi', 1),
  (1, 'Kartu Keluarga', 2458, 'terverifikasi', 2),
  (1, 'Ijazah SMA Terakhir', 3174, 'terverifikasi', 3),
  (1, 'Akta Kelahiran', 1843, 'pending', 4),
  (1, 'Foto KTM Lama', NULL, 'belum_ada', 5);

INSERT INTO pengumuman (judul, ringkasan, isi, kategori_id, target, penulis, tanggal_acara, published_at) VALUES
  ('Pembayaran SPP Semester Ganjil',
   'Pembayaran SPP semester ganjil 2026/2027 dibuka hingga 15 Oktober 2026.',
   'Diberitahukan kepada seluruh mahasiswa bahwa pembayaran SPP/UKT semester ganjil tahun akademik 2026/2027 dibuka mulai hari ini hingga 15 Oktober 2026. Pembayaran dapat dilakukan melalui virtual account bank mitra atau secara manual di loket Bagian Keuangan pada hari kerja pukul 08.00–15.00 WIB.\n\nMahasiswa yang belum melunasi pembayaran hingga batas waktu tidak dapat mengisi KRS. Untuk pengajuan cicilan atau keringanan, silakan menghubungi Bagian Keuangan.',
   1, 'mahasiswa', 'Bagian Keuangan', NULL, NOW() - INTERVAL 2 HOUR),
  ('Jadwal UTS Semester Ganjil',
   'UTS semester ganjil dilaksanakan 12–24 Oktober 2026. Jadwal per kelas tersedia di prodi.',
   'Ujian Tengah Semester (UTS) semester ganjil 2026/2027 akan dilaksanakan pada 12–24 Oktober 2026. Jadwal lengkap per kelas dapat dilihat di papan pengumuman program studi masing-masing.\n\nMahasiswa wajib membawa Kartu Tanda Mahasiswa (KTM) dan kartu ujian. Mahasiswa dengan kehadiran di bawah 75% tidak diperkenankan mengikuti UTS.',
   1, 'semua', 'BAAK', NULL, NOW() - INTERVAL 1 DAY),
  ('Kajian Rutin Jumat: Adab Menuntut Ilmu',
   'Kajian rutin bersama Ust. H. Zainal Abidin di Masjid Kampus setelah salat Jumat.',
   'Lembaga Dakwah Kampus mengundang seluruh sivitas akademika untuk mengikuti kajian rutin Jumat dengan tema "Adab Menuntut Ilmu" bersama Ust. H. Zainal Abidin, Lc., M.Ag. Kajian dilaksanakan di Masjid Kampus IAI Sukabumi setelah salat Jumat.',
   3, 'semua', 'Lembaga Dakwah Kampus', DATE(NOW()) + INTERVAL 7 DAY + INTERVAL 13 HOUR, NOW() - INTERVAL 2 DAY),
  ('Penyesuaian Kalender Akademik 2026/2027',
   'Terdapat penyesuaian tanggal libur semester dan masa tambah/batal KRS.',
   'Berdasarkan hasil rapat pimpinan, kalender akademik 2026/2027 mengalami penyesuaian pada masa tambah/batal KRS (diperpanjang satu minggu) dan libur akhir semester ganjil. Kalender terbaru dapat diunduh melalui laman resmi kampus.',
   1, 'semua', 'Wakil Rektor I', NULL, NOW() - INTERVAL 3 DAY),
  ('Perpustakaan Buka Hingga Pukul 20.00',
   'Mulai Oktober, layanan perpustakaan diperpanjang hingga pukul 20.00 WIB.',
   'Dalam rangka mendukung kegiatan belajar mahasiswa menjelang UTS, layanan perpustakaan IAI Sukabumi diperpanjang hingga pukul 20.00 WIB setiap Senin–Kamis mulai 1 Oktober 2026.',
   2, 'semua', 'UPT Perpustakaan', NULL, NOW() - INTERVAL 5 DAY),
  ('Seminar Nasional Transformasi Digital Pendidikan Islam',
   'Seminar nasional di Aula Utama, terbuka untuk mahasiswa dengan sertifikat.',
   'IAI Sukabumi menyelenggarakan Seminar Nasional "Transformasi Digital Pendidikan Islam" di Aula Utama. Pendaftaran gratis bagi mahasiswa IAI Sukabumi dan peserta akan mendapatkan e-sertifikat.',
   3, 'semua', 'Humas IAI Sukabumi', DATE(NOW()) + INTERVAL 14 DAY + INTERVAL 8 HOUR, NOW() - INTERVAL 6 DAY),
  ('Periode Input Nilai UTS Dibuka',
   'Dosen dapat mulai menginput nilai UTS melalui portal dosen.',
   'Periode input nilai UTS untuk dosen dibuka mulai hari ini. Mohon nilai diinput paling lambat dua minggu setelah pelaksanaan ujian.',
   1, 'dosen', 'BAAK', NULL, NOW() - INTERVAL 4 HOUR);

INSERT INTO notifikasi (user_id, judul, pesan, tipe, tautan, created_at) VALUES
  (1, 'Dokumen Akta Kelahiran Menunggu Verifikasi', 'Berkas sedang diperiksa oleh BAAK', 'dokumen', '/biodata', NOW() - INTERVAL 1 DAY),
  (1, 'KRS Semester Ganjil Disetujui', 'KRS 2026/2027 Ganjil telah disetujui Dosen PA', 'info', '/akademik/krs', NOW() - INTERVAL 2 DAY),
  (1, 'Pendaftaran Sidang TA', 'Pendaftaran dibuka pada 20 Oktober', 'jadwal', NULL, NOW() - INTERVAL 3 DAY);

INSERT INTO aktivitas (user_id, judul, ikon, created_at) VALUES
  (1, 'Pembayaran UKT Semester 5 Ganjil', 'bayar', '2026-08-01 10:12:00'),
  (1, 'Pengunduhan KHS Semester Genap', 'unduh', NOW() - INTERVAL 1 DAY),
  (1, 'Pembaruan Biodata Mahasiswa', 'edit', NOW() - INTERVAL 2 DAY);

INSERT INTO tagihan (id, no_tagihan, mahasiswa_id, semester_ke, periode, tahun_akademik, jenis_pembayaran,
  jumlah, dibayar, status, jatuh_tempo, tanggal_bayar, metode_bayar, no_kuitansi) VALUES
  (1, 'TGH-20241-0102523025', 1, 1, 'Ganjil', '2024/2025', 'Uang Pangkal & UKT', 14500000, 14500000, 'lunas', '2024-08-31', '2024-08-10 09:21:00', 'Virtual Account', 'KWT-20241-000125'),
  (2, 'TGH-20242-0102523025', 1, 2, 'Genap',  '2024/2025', 'UKT / SPP Tetap',     8000000,  8000000, 'lunas', '2025-02-28', '2025-02-02 13:05:00', 'Virtual Account', 'KWT-20242-000342'),
  (3, 'TGH-20251-0102523025', 1, 3, 'Ganjil', '2025/2026', 'UKT / SPP Tetap',     8000000,  8000000, 'lunas', '2025-08-31', '2025-08-15 10:40:00', 'Transfer Manual', 'KWT-20251-000518'),
  (4, 'TGH-20252-0102523025', 1, 4, 'Genap',  '2025/2026', 'UKT / SPP Tetap',     8500000,  8500000, 'lunas', '2026-02-28', '2026-02-04 08:55:00', 'Virtual Account', 'KWT-20252-000207'),
  (5, 'TGH-20261-0102523025', 1, 5, 'Ganjil', '2026/2027', 'UKT / SPP Tetap',     8500000,  8500000, 'lunas', '2026-08-31', '2026-08-01 10:12:00', 'Virtual Account', 'KWT-20261-000094'),
  -- Tagihan bercicilan: dibayar/status mengikuti tagihan_termin, jatuh_tempo = termin terakhir
  (6, 'TGH-20261-0102523026', 2, 3, 'Ganjil', '2026/2027', 'UKT / SPP Tetap',     7800000,  1300000, 'cicilan', '2027-02-15', NULL, NULL, NULL),
  (7, 'TGH-20261-0102523027', 3, 3, 'Ganjil', '2026/2027', 'UKT / SPP Tetap',     7200000,  2400000, 'cicilan', '2027-02-15', NULL, NULL, NULL),
  -- Mahasiswa baru: bayar sekaligus, belum lunas (bisa di-ACC penuh atau dipecah jadi cicilan oleh Admin Keuangan)
  (8, 'TGH-20261-0102523028', 4, 1, 'Ganjil', '2026/2027', 'Uang Pangkal & UKT', 9000000,        0, 'belum_lunas', '2026-10-31', NULL, NULL, NULL);

INSERT INTO tagihan_termin (id, tagihan_id, termin_ke, jumlah, jatuh_tempo, status, tanggal_bayar, metode_bayar,
  no_kuitansi, diverifikasi_oleh, diverifikasi_at, catatan) VALUES
  (1,  6, 1, 1300000, '2026-09-15', 'lunas',       '2026-09-10 10:15:00', 'Transfer Manual', 'KWT-20261-T00001', 4, '2026-09-10 14:02:00', NULL),
  (2,  6, 2, 1300000, '2026-10-15', 'belum_bayar', NULL, NULL, NULL, NULL, NULL, NULL),
  (3,  6, 3, 1300000, '2026-11-15', 'belum_bayar', NULL, NULL, NULL, NULL, NULL, NULL),
  (4,  6, 4, 1300000, '2026-12-15', 'belum_bayar', NULL, NULL, NULL, NULL, NULL, NULL),
  (5,  6, 5, 1300000, '2027-01-15', 'belum_bayar', NULL, NULL, NULL, NULL, NULL, NULL),
  (6,  6, 6, 1300000, '2027-02-15', 'belum_bayar', NULL, NULL, NULL, NULL, NULL, NULL),
  (7,  7, 1, 1200000, '2026-09-15', 'lunas',       '2026-09-05 09:30:00', 'Tunai di Loket Keuangan', 'KWT-20261-T00007', 4, '2026-09-05 09:31:00', NULL),
  (8,  7, 2, 1200000, '2026-10-15', 'lunas',       '2026-10-12 13:45:00', 'Transfer Manual', 'KWT-20261-T00008', 4, '2026-10-13 08:20:00', NULL),
  (9,  7, 3, 1200000, '2026-11-15', 'belum_bayar', NULL, NULL, NULL, NULL, NULL, NULL),
  (10, 7, 4, 1200000, '2026-12-15', 'belum_bayar', NULL, NULL, NULL, NULL, NULL, NULL),
  (11, 7, 5, 1200000, '2027-01-15', 'belum_bayar', NULL, NULL, NULL, NULL, NULL, NULL),
  (12, 7, 6, 1200000, '2027-02-15', 'belum_bayar', NULL, NULL, NULL, NULL, NULL, NULL);

-- Jejak verifikasi (format keterangan: "<no_tagihan> | <uraian>", dibaca halaman riwayat Admin Keuangan)
INSERT INTO audit_log (user_id, aksi, keterangan, created_at) VALUES
  (4, 'tagihan_cicilan',    'TGH-20261-0102523026 | Dipecah menjadi 6 termin bulanan', '2026-08-20 10:00:00'),
  (4, 'tagihan_cicilan',    'TGH-20261-0102523027 | Dipecah menjadi 6 termin bulanan', '2026-08-20 10:05:00'),
  (4, 'tagihan_verifikasi', 'TGH-20261-0102523027 | Termin 1 (September 2026) di-ACC lunas · Tunai di Loket Keuangan', '2026-09-05 09:31:00'),
  (4, 'tagihan_verifikasi', 'TGH-20261-0102523026 | Termin 1 (September 2026) di-ACC lunas · Transfer Manual', '2026-09-10 14:02:00'),
  (4, 'tagihan_verifikasi', 'TGH-20261-0102523027 | Termin 2 (Oktober 2026) di-ACC lunas · Transfer Manual', '2026-10-13 08:20:00');

INSERT INTO notifikasi (user_id, judul, pesan, tipe, tautan, created_at) VALUES
  (3, 'Cicilan UKT Oktober 2026 Lewat Jatuh Tempo', 'Segera lakukan pembayaran termin 2', 'peringatan', '/keuangan', NOW() - INTERVAL 1 DAY);

-- Rekening contoh untuk halaman Konfirmasi Pembayaran (data master berisi teks pengganti).
UPDATE pengaturan
   SET nilai = 'Bank Syariah Indonesia (BSI) · No. Rek. 7012345678 · a.n. Institut Agama Islam Sukabumi (CONTOH)'
 WHERE kunci = 'konfirmasi_rekening_tujuan';

-- >>>>>>>>>> database/data-demo-akademik.sql

-- =====================================================================
-- SIDIK — Data DEMO SIAKAD (dibuat oleh scripts/gen-demo-akademik.py, jangan diedit manual)
-- Dijalankan setelah data-demo.sql: npm run db:demo
-- =====================================================================

SET time_zone = '+07:00';

INSERT INTO ruang (id, kode, nama, kapasitas) VALUES
  (1, 'R101', 'Ruang 101', 40),
  (2, 'R105', 'Ruang 105', 40),
  (3, 'R106', 'Ruang 106', 40),
  (4, 'R201', 'Ruang 201', 45),
  (5, 'R301', 'Ruang 301', 40),
  (6, 'R305', 'Ruang 305', 40),
  (7, 'R402', 'Ruang 402', 50),
  (8, 'LAB1', 'Lab Komputer 1', 30),
  (9, 'LAB2', 'Lab Komputer 2', 30),
  (10, 'MSJ', 'Masjid Kampus', 200);

INSERT INTO kurikulum (id, prodi_id, kode, nama, angkatan_mulai) VALUES
  (1, 1, 'SI-2024', 'Kurikulum Sistem Informasi 2024', 2024),
  (2, 2, 'PAI-2024', 'Kurikulum PAI 2024', 2024);

INSERT INTO mata_kuliah (id, kurikulum_id, kode, nama, sks, semester, jenis) VALUES
  (1, 1, 'SI101', 'Pengantar Sistem Informasi', 3, 1, 'wajib'),
  (2, 1, 'SI102', 'Algoritma dan Pemrograman', 3, 1, 'wajib'),
  (3, 1, 'SI103', 'Matematika Diskrit', 3, 1, 'wajib'),
  (4, 1, 'SI104', 'Bahasa Indonesia', 2, 1, 'wajib'),
  (5, 1, 'SI105', 'Pendidikan Agama Islam', 2, 1, 'wajib'),
  (6, 1, 'SI106', 'Bahasa Inggris I', 2, 1, 'wajib'),
  (7, 1, 'SI107', 'Pancasila', 2, 1, 'wajib'),
  (8, 1, 'SI201', 'Struktur Data', 3, 2, 'wajib'),
  (9, 1, 'SI202', 'Basis Data', 3, 2, 'wajib'),
  (10, 1, 'SI203', 'Statistika', 3, 2, 'wajib'),
  (11, 1, 'SI204', 'Sistem Operasi', 3, 2, 'wajib'),
  (12, 1, 'SI205', 'Studi Al-Qur''an', 2, 2, 'wajib'),
  (13, 1, 'SI206', 'Bahasa Inggris II', 2, 2, 'wajib'),
  (14, 1, 'SI207', 'Kewarganegaraan', 2, 2, 'wajib'),
  (15, 1, 'SI301', 'Pemrograman Berorientasi Objek', 3, 3, 'wajib'),
  (16, 1, 'SI302', 'Analisis dan Perancangan SI', 3, 3, 'wajib'),
  (17, 1, 'SI303', 'Jaringan Komputer', 3, 3, 'wajib'),
  (18, 1, 'SI304', 'Pemrograman Web', 3, 3, 'wajib'),
  (19, 1, 'SI305', 'Manajemen Basis Data', 3, 3, 'wajib'),
  (20, 1, 'SI306', 'Fiqih Muamalah', 2, 3, 'wajib'),
  (21, 1, 'SI307', 'Bahasa Arab', 2, 3, 'wajib'),
  (22, 1, 'SI401', 'Rekayasa Perangkat Lunak', 3, 4, 'wajib'),
  (23, 1, 'SI402', 'Interaksi Manusia dan Komputer', 3, 4, 'wajib'),
  (24, 1, 'SI403', 'Sistem Informasi Manajemen', 3, 4, 'wajib'),
  (25, 1, 'SI404', 'Pemrograman Mobile', 3, 4, 'wajib'),
  (26, 1, 'SI405', 'Etika Profesi', 2, 4, 'wajib'),
  (27, 1, 'SI406', 'Akuntansi Dasar', 3, 4, 'wajib'),
  (28, 1, 'SI501', 'Pemrograman Web Lanjut', 3, 5, 'wajib'),
  (29, 1, 'SI502', 'Manajemen Proyek SI', 3, 5, 'wajib'),
  (30, 1, 'SI503', 'Keamanan Sistem Informasi', 3, 5, 'wajib'),
  (31, 1, 'SI504', 'Data Mining', 3, 5, 'pilihan'),
  (32, 1, 'SI505', 'Kewirausahaan Digital', 2, 5, 'wajib'),
  (33, 1, 'SI506', 'Metodologi Penelitian', 2, 5, 'wajib'),
  (34, 1, 'SI507', 'Bahasa Arab Akademik', 2, 5, 'wajib'),
  (35, 1, 'SI601', 'Audit Sistem Informasi', 3, 6, 'wajib'),
  (36, 1, 'SI602', 'E-Business', 3, 6, 'pilihan'),
  (37, 1, 'SI701', 'Kuliah Kerja Nyata', 4, 7, 'wajib'),
  (38, 1, 'SI801', 'Skripsi', 6, 8, 'wajib'),
  (39, 2, 'PAI101', 'Ulumul Qur''an', 2, 1, 'wajib'),
  (40, 2, 'PAI102', 'Ulumul Hadits', 2, 1, 'wajib'),
  (41, 2, 'PAI103', 'Pengantar Studi Islam', 3, 1, 'wajib'),
  (42, 2, 'PAI104', 'Bahasa Arab I', 3, 1, 'wajib'),
  (43, 2, 'PAI105', 'Ilmu Pendidikan', 3, 1, 'wajib'),
  (44, 2, 'PAI106', 'Pancasila', 2, 1, 'wajib'),
  (45, 2, 'PAI201', 'Tafsir Tarbawi', 3, 2, 'wajib'),
  (46, 2, 'PAI202', 'Hadits Tarbawi', 3, 2, 'wajib'),
  (47, 2, 'PAI203', 'Bahasa Arab II', 3, 2, 'wajib'),
  (48, 2, 'PAI204', 'Psikologi Pendidikan', 3, 2, 'wajib'),
  (49, 2, 'PAI205', 'Fiqih Ibadah', 3, 2, 'wajib'),
  (50, 2, 'PAI301', 'Metodologi Pembelajaran PAI', 3, 3, 'wajib'),
  (51, 2, 'PAI302', 'Pengembangan Kurikulum', 3, 3, 'wajib'),
  (52, 2, 'PAI303', 'Sejarah Peradaban Islam', 3, 3, 'wajib'),
  (53, 2, 'PAI304', 'Akhlak Tasawuf', 2, 3, 'wajib'),
  (54, 2, 'PAI305', 'Fiqih Muamalah', 3, 3, 'wajib'),
  (55, 2, 'PAI306', 'Statistik Pendidikan', 3, 3, 'wajib');

INSERT INTO prasyarat_mk (mk_id, prasyarat_mk_id, nilai_min) VALUES
  (8, 2, 'C'),
  (15, 8, 'C'),
  (16, 1, 'C'),
  (18, 2, 'C'),
  (19, 9, 'C'),
  (28, 18, 'C'),
  (31, 10, 'C'),
  (47, 42, 'C');

-- Semester aktif 2026/2027 Ganjil. Periode KRS, tambah/batal, dan input nilai sengaja dibuka lebar
-- agar semua alur dapat dicoba; sesuaikan tanggalnya di menu Tahun & Kalender Akademik.
INSERT INTO tahun_akademik (id, kode, tahun, periode, aktif, krs_mulai, krs_selesai, perubahan_mulai, perubahan_selesai,
  kuliah_mulai, kuliah_selesai, uts_mulai, uts_selesai, uas_mulai, uas_selesai, nilai_mulai, nilai_selesai) VALUES
  (1, '20241', '2024/2025', 'Ganjil', 0, '2024-08-01', '2024-08-31', '2024-09-02', '2024-09-13', '2024-09-02', '2024-12-20', '2024-10-21', '2024-10-31', '2024-12-09', '2024-12-20', '2024-12-09', '2025-01-10'),
  (2, '20242', '2024/2025', 'Genap',  0, '2025-01-20', '2025-02-14', '2025-02-17', '2025-02-28', '2025-02-17', '2025-06-13', '2025-04-14', '2025-04-25', '2025-06-02', '2025-06-13', '2025-06-02', '2025-07-04'),
  (3, '20251', '2025/2026', 'Ganjil', 0, '2025-08-01', '2025-08-29', '2025-09-01', '2025-09-12', '2025-09-01', '2025-12-19', '2025-10-20', '2025-10-31', '2025-12-08', '2025-12-19', '2025-12-08', '2026-01-09'),
  (4, '20252', '2025/2026', 'Genap',  0, '2026-01-19', '2026-02-13', '2026-02-16', '2026-02-27', '2026-02-16', '2026-06-12', '2026-04-13', '2026-04-24', '2026-06-01', '2026-06-12', '2026-06-01', '2026-07-03'),
  (5, '20261', '2026/2027', 'Ganjil', 1, '2026-08-01', '2026-12-31', '2026-09-01', '2026-12-31', '2026-09-01', '2026-12-18', '2026-10-12', '2026-10-24', '2026-12-07', '2026-12-18', '2026-11-01', '2027-01-15');

INSERT INTO agenda_akademik (tahun_akademik_id, judul, mulai, selesai, jenis) VALUES
  (5, 'Masa Orientasi Mahasiswa Baru', '2026-08-24', '2026-08-28', 'kegiatan'),
  (5, 'Libur Maulid Nabi Muhammad SAW', '2026-08-26', '2026-08-26', 'libur'),
  (5, 'Dies Natalis IAI Sukabumi', '2026-11-10', '2026-11-10', 'kegiatan'),
  (5, 'Libur Akhir Semester Ganjil', '2026-12-21', '2027-01-31', 'libur'),
  (5, 'Wisuda Periode I', '2027-01-23', '2027-01-23', 'kegiatan');

INSERT INTO kelas (id, tahun_akademik_id, mk_id, nama, dosen_id, kuota, terisi, dipublikasi) VALUES
  (1, 1, 1, 'A', 3, 40, 1, 1),
  (2, 1, 2, 'A', 1, 40, 1, 1),
  (3, 1, 3, 'A', 2, 40, 1, 1),
  (4, 1, 4, 'A', 3, 40, 1, 1),
  (5, 1, 5, 'A', 4, 40, 1, 1),
  (6, 1, 6, 'A', 2, 40, 1, 1),
  (7, 1, 7, 'A', 3, 40, 1, 1),
  (8, 2, 8, 'A', 1, 40, 1, 1),
  (9, 2, 9, 'A', 2, 40, 1, 1),
  (10, 2, 10, 'A', 3, 40, 1, 1),
  (11, 2, 11, 'A', 1, 40, 1, 1),
  (12, 2, 12, 'A', 4, 40, 1, 1),
  (13, 2, 13, 'A', 3, 40, 1, 1),
  (14, 2, 14, 'A', 1, 40, 1, 1),
  (15, 3, 15, 'A', 2, 40, 1, 1),
  (16, 3, 16, 'A', 3, 40, 1, 1),
  (17, 3, 17, 'A', 1, 40, 1, 1),
  (18, 3, 18, 'A', 2, 40, 1, 1),
  (19, 3, 19, 'A', 3, 40, 1, 1),
  (20, 3, 20, 'A', 4, 40, 1, 1),
  (21, 3, 21, 'A', 4, 40, 1, 1),
  (22, 4, 22, 'A', 3, 40, 1, 1),
  (23, 4, 23, 'A', 1, 40, 1, 1),
  (24, 4, 24, 'A', 2, 40, 1, 1),
  (25, 4, 25, 'A', 3, 40, 1, 1),
  (26, 4, 26, 'A', 1, 40, 1, 1),
  (27, 4, 27, 'A', 2, 40, 1, 1),
  (28, 3, 1, 'A', 3, 40, 1, 1),
  (29, 3, 2, 'A', 1, 40, 1, 1),
  (30, 3, 3, 'A', 2, 40, 1, 1),
  (31, 3, 4, 'A', 3, 40, 1, 1),
  (32, 3, 5, 'A', 4, 40, 1, 1),
  (33, 3, 6, 'A', 2, 40, 1, 1),
  (34, 3, 7, 'A', 3, 40, 1, 1),
  (35, 4, 8, 'A', 1, 40, 1, 1),
  (36, 4, 9, 'A', 2, 40, 1, 1),
  (37, 4, 10, 'A', 3, 40, 1, 1),
  (38, 4, 11, 'A', 1, 40, 1, 1),
  (39, 4, 12, 'A', 4, 40, 1, 1),
  (40, 4, 13, 'A', 3, 40, 1, 1),
  (41, 4, 14, 'A', 1, 40, 1, 1),
  (42, 3, 39, 'A', 4, 40, 1, 1),
  (43, 3, 40, 'A', 5, 40, 1, 1),
  (44, 3, 41, 'A', 4, 40, 1, 1),
  (45, 3, 42, 'A', 5, 40, 1, 1),
  (46, 3, 43, 'A', 4, 40, 1, 1),
  (47, 3, 44, 'A', 5, 40, 1, 1),
  (48, 4, 45, 'A', 4, 40, 1, 1),
  (49, 4, 46, 'A', 5, 40, 1, 1),
  (50, 4, 47, 'A', 4, 40, 1, 1),
  (51, 4, 48, 'A', 5, 40, 1, 1),
  (52, 4, 49, 'A', 4, 40, 1, 1),
  (53, 5, 28, 'A', 3, 40, 1, 1),
  (54, 5, 29, 'A', 1, 40, 1, 1),
  (55, 5, 30, 'A', 2, 40, 1, 1),
  (56, 5, 31, 'A', 3, 40, 1, 1),
  (57, 5, 32, 'A', 1, 40, 1, 1),
  (58, 5, 33, 'A', 1, 40, 1, 1),
  (59, 5, 34, 'A', 4, 40, 1, 1),
  (60, 5, 15, 'A', 2, 40, 0, 1),
  (61, 5, 16, 'A', 3, 40, 0, 1),
  (62, 5, 17, 'A', 1, 40, 0, 1),
  (63, 5, 18, 'A', 2, 40, 0, 1),
  (64, 5, 19, 'A', 3, 40, 0, 1),
  (65, 5, 20, 'A', 4, 40, 0, 1),
  (66, 5, 21, 'A', 5, 40, 0, 1),
  (67, 5, 21, 'B', 4, 40, 0, 1),
  (68, 5, 1, 'A', 3, 40, 0, 1),
  (69, 5, 2, 'A', 1, 40, 0, 1),
  (70, 5, 3, 'A', 2, 40, 0, 1),
  (71, 5, 4, 'A', 3, 40, 0, 1),
  (72, 5, 5, 'A', 4, 40, 0, 1),
  (73, 5, 6, 'A', 2, 40, 0, 1),
  (74, 5, 7, 'A', 3, 40, 0, 1),
  (75, 5, 50, 'A', 4, 40, 1, 1),
  (76, 5, 51, 'A', 5, 40, 1, 1),
  (77, 5, 52, 'A', 4, 40, 1, 1),
  (78, 5, 53, 'A', 5, 40, 1, 1),
  (79, 5, 54, 'A', 4, 40, 1, 1),
  (80, 5, 55, 'A', 5, 40, 1, 1);

INSERT INTO jadwal_kelas (kelas_id, hari, jam_mulai, jam_selesai, ruang_id) VALUES
  (53, 2, '08:00', '10:30', 9),
  (54, 2, '13:00', '15:30', 7),
  (55, 3, '10:30', '13:00', 6),
  (56, 4, '13:00', '15:30', 8),
  (57, 4, '08:00', '09:40', 4),
  (58, 5, '08:00', '09:40', 7),
  (59, 6, '08:00', '09:40', 2),
  (60, 1, '08:00', '10:30', 8),
  (61, 1, '13:00', '15:30', 5),
  (62, 2, '08:00', '10:30', 5),
  (63, 3, '08:00', '10:30', 9),
  (64, 3, '13:00', '15:30', 8),
  (65, 4, '10:00', '11:40', 2),
  (66, 4, '10:30', '12:10', 3),
  (67, 5, '13:00', '14:40', 3),
  (68, 1, '08:00', '10:30', 1),
  (69, 2, '13:00', '15:30', 8),
  (70, 3, '08:00', '10:30', 1),
  (71, 4, '13:00', '14:40', 1),
  (72, 5, '08:00', '09:40', 10),
  (73, 5, '10:00', '11:40', 1),
  (74, 6, '10:00', '11:40', 4),
  (75, 1, '08:00', '10:30', 2),
  (76, 1, '13:00', '15:30', 2),
  (77, 2, '08:00', '10:30', 3),
  (78, 3, '08:00', '09:40', 3),
  (79, 3, '10:00', '12:30', 2),
  (80, 4, '08:00', '10:30', 3);

INSERT INTO krs (id, mahasiswa_id, tahun_akademik_id, semester_ke, status, maks_sks, ips_acuan, diajukan_at, diproses_at, diproses_oleh) VALUES
  (1, 1, 1, 1, 'disetujui', 24, NULL, '2024-08-20 09:00:00', '2024-08-20 15:00:00', 2),
  (2, 1, 2, 2, 'disetujui', 24, NULL, '2025-02-10 09:00:00', '2025-02-10 15:00:00', 2),
  (3, 1, 3, 3, 'disetujui', 24, NULL, '2025-08-20 09:00:00', '2025-08-20 15:00:00', 2),
  (4, 1, 4, 4, 'disetujui', 24, NULL, '2026-02-10 09:00:00', '2026-02-10 15:00:00', 2),
  (5, 2, 3, 1, 'disetujui', 24, NULL, '2025-08-20 09:00:00', '2025-08-20 15:00:00', 2),
  (6, 2, 4, 2, 'disetujui', 24, NULL, '2026-02-10 09:00:00', '2026-02-10 15:00:00', 2),
  (7, 3, 3, 1, 'disetujui', 24, NULL, '2025-08-20 09:00:00', '2025-08-20 15:00:00', 2),
  (8, 3, 4, 2, 'disetujui', 24, NULL, '2026-02-10 09:00:00', '2026-02-10 15:00:00', 2),
  (9, 1, 5, 5, 'disetujui', 24, 3.69, '2026-11-20 09:00:00', '2026-11-21 10:00:00', 2),
  (10, 3, 5, 3, 'diajukan', 24, 3.85, '2026-11-20 09:00:00', NULL, NULL);

INSERT INTO krs_detail (id, krs_id, kelas_id) VALUES
  (1, 1, 1),
  (2, 1, 2),
  (3, 1, 3),
  (4, 1, 4),
  (5, 1, 5),
  (6, 1, 6),
  (7, 1, 7),
  (8, 2, 8),
  (9, 2, 9),
  (10, 2, 10),
  (11, 2, 11),
  (12, 2, 12),
  (13, 2, 13),
  (14, 2, 14),
  (15, 3, 15),
  (16, 3, 16),
  (17, 3, 17),
  (18, 3, 18),
  (19, 3, 19),
  (20, 3, 20),
  (21, 3, 21),
  (22, 4, 22),
  (23, 4, 23),
  (24, 4, 24),
  (25, 4, 25),
  (26, 4, 26),
  (27, 4, 27),
  (28, 5, 28),
  (29, 5, 29),
  (30, 5, 30),
  (31, 5, 31),
  (32, 5, 32),
  (33, 5, 33),
  (34, 5, 34),
  (35, 6, 35),
  (36, 6, 36),
  (37, 6, 37),
  (38, 6, 38),
  (39, 6, 39),
  (40, 6, 40),
  (41, 6, 41),
  (42, 7, 42),
  (43, 7, 43),
  (44, 7, 44),
  (45, 7, 45),
  (46, 7, 46),
  (47, 7, 47),
  (48, 8, 48),
  (49, 8, 49),
  (50, 8, 50),
  (51, 8, 51),
  (52, 8, 52),
  (53, 9, 53),
  (54, 9, 54),
  (55, 9, 55),
  (56, 9, 56),
  (57, 9, 57),
  (58, 9, 58),
  (59, 9, 59),
  (60, 10, 75),
  (61, 10, 76),
  (62, 10, 77),
  (63, 10, 78),
  (64, 10, 79),
  (65, 10, 80);

INSERT INTO nilai (krs_detail_id, nilai_angka, nilai_huruf, bobot, status, sumber) VALUES
  (1, 88, 'A', 4.0, 'dipublikasi', 'migrasi'),
  (2, 91, 'A', 4.0, 'dipublikasi', 'migrasi'),
  (3, 79, 'B+', 3.5, 'dipublikasi', 'migrasi'),
  (4, 84, 'A-', 3.75, 'dipublikasi', 'migrasi'),
  (5, 90, 'A', 4.0, 'dipublikasi', 'migrasi'),
  (6, 76, 'B+', 3.5, 'dipublikasi', 'migrasi'),
  (7, 86, 'A', 4.0, 'dipublikasi', 'migrasi'),
  (8, 82, 'A-', 3.75, 'dipublikasi', 'migrasi'),
  (9, 86, 'A', 4.0, 'dipublikasi', 'migrasi'),
  (10, 74, 'B', 3.0, 'dipublikasi', 'migrasi'),
  (11, 78, 'B+', 3.5, 'dipublikasi', 'migrasi'),
  (12, 92, 'A', 4.0, 'dipublikasi', 'migrasi'),
  (13, 80, 'A-', 3.75, 'dipublikasi', 'migrasi'),
  (14, 85, 'A', 4.0, 'dipublikasi', 'migrasi'),
  (15, 87, 'A', 4.0, 'dipublikasi', 'migrasi'),
  (16, 76, 'B+', 3.5, 'dipublikasi', 'migrasi'),
  (17, 81, 'A-', 3.75, 'dipublikasi', 'migrasi'),
  (18, 89, 'A', 4.0, 'dipublikasi', 'migrasi'),
  (19, 83, 'A-', 3.75, 'dipublikasi', 'migrasi'),
  (20, 88, 'A', 4.0, 'dipublikasi', 'migrasi'),
  (21, 72, 'B', 3.0, 'dipublikasi', 'migrasi'),
  (22, 84, 'A-', 3.75, 'dipublikasi', 'migrasi'),
  (23, 90, 'A', 4.0, 'dipublikasi', 'migrasi'),
  (24, 77, 'B+', 3.5, 'dipublikasi', 'migrasi'),
  (25, 86, 'A', 4.0, 'dipublikasi', 'migrasi'),
  (26, 88, 'A', 4.0, 'dipublikasi', 'migrasi'),
  (27, 73, 'B', 3.0, 'dipublikasi', 'migrasi'),
  (28, 72, 'B', 3.0, 'dipublikasi', 'migrasi'),
  (29, 68, 'B-', 2.75, 'dipublikasi', 'migrasi'),
  (30, 61, 'C+', 2.5, 'dipublikasi', 'migrasi'),
  (31, 80, 'A-', 3.75, 'dipublikasi', 'migrasi'),
  (32, 85, 'A', 4.0, 'dipublikasi', 'migrasi'),
  (33, 74, 'B', 3.0, 'dipublikasi', 'migrasi'),
  (34, 78, 'B+', 3.5, 'dipublikasi', 'migrasi'),
  (35, 66, 'B-', 2.75, 'dipublikasi', 'migrasi'),
  (36, 70, 'B', 3.0, 'dipublikasi', 'migrasi'),
  (37, 58, 'C', 2.0, 'dipublikasi', 'migrasi'),
  (38, 63, 'C+', 2.5, 'dipublikasi', 'migrasi'),
  (39, 82, 'A-', 3.75, 'dipublikasi', 'migrasi'),
  (40, 71, 'B', 3.0, 'dipublikasi', 'migrasi'),
  (41, 76, 'B+', 3.5, 'dipublikasi', 'migrasi'),
  (42, 90, 'A', 4.0, 'dipublikasi', 'migrasi'),
  (43, 88, 'A', 4.0, 'dipublikasi', 'migrasi'),
  (44, 85, 'A', 4.0, 'dipublikasi', 'migrasi'),
  (45, 82, 'A-', 3.75, 'dipublikasi', 'migrasi'),
  (46, 87, 'A', 4.0, 'dipublikasi', 'migrasi'),
  (47, 91, 'A', 4.0, 'dipublikasi', 'migrasi'),
  (48, 86, 'A', 4.0, 'dipublikasi', 'migrasi'),
  (49, 84, 'A-', 3.75, 'dipublikasi', 'migrasi'),
  (50, 79, 'B+', 3.5, 'dipublikasi', 'migrasi'),
  (51, 88, 'A', 4.0, 'dipublikasi', 'migrasi'),
  (52, 90, 'A', 4.0, 'dipublikasi', 'migrasi');

-- Cache IPK & SKS lulus (dihitung dari nilai di atas)
UPDATE mahasiswa SET ipk = 3.73, total_sks = 71 WHERE id = 1;
UPDATE mahasiswa SET ipk = 2.99, total_sks = 35 WHERE id = 2;
UPDATE mahasiswa SET ipk = 3.9, total_sks = 30 WHERE id = 3;
UPDATE mahasiswa SET ipk = NULL, total_sks = 0 WHERE id = 4;

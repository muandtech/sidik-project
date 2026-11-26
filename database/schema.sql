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

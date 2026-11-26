-- =====================================================================
-- E-Learning — skema
-- Gabungan dari: elearning/database/schema.sql
-- Data terisi otomatis lewat sinkronisasi dari SIDIK.
-- PERINGATAN: impor berkas ini MENGHAPUS lalu membuat ulang tabel di database elearning_db.
--
-- Impor lewat phpMyAdmin (tab Import) atau terminal:
--   /Applications/XAMPP/xamppfiles/bin/mysql -uroot -h127.0.0.1 < elearning_db.sql
-- =====================================================================

SET NAMES utf8mb4;
CREATE DATABASE IF NOT EXISTS `elearning_db` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `elearning_db`;

-- >>>>>>>>>> elearning/database/schema.sql

-- =====================================================================
-- E-Learning IAI Sukabumi — skema basis data (terpisah dari SIDIK, NFR-15)
-- Tidak menyimpan password maupun data keuangan (BR-EL-08); identitas berasal dari SSO SIDIK.
--   npm run db:setup   (database ELEARNING_DB_NAME, default elearning_db)
-- PERINGATAN: berkas ini menghapus lalu membuat ulang seluruh tabel E-Learning.
-- =====================================================================

SET time_zone = '+07:00';
SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS audit_log, notifikasi, sync_log, grade_submission, nilai_manual, komponen_nilai, forum_post, forum_topik,
  presensi, presensi_sesi, attempt, kuis_soal, kuis, bank_soal, submission, tugas, materi, pertemuan, enrollment,
  course_teacher, courses, oidc_state, sessions, users, pengaturan;
SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE pengaturan (
  kunci       VARCHAR(60) PRIMARY KEY,
  nilai       TEXT        NOT NULL,
  keterangan  VARCHAR(255) NULL
) ENGINE=InnoDB;

-- Salinan identitas minimum dari SIDIK (EL_USER).
CREATE TABLE users (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  sidik_user_id  INT UNSIGNED NOT NULL UNIQUE COMMENT 'sub pada ID token SIDIK',
  username       VARCHAR(50)  NOT NULL COMMENT 'NIM/NIDN',
  nama           VARCHAR(120) NOT NULL,
  email          VARCHAR(120) NOT NULL,
  role           ENUM('mahasiswa','dosen','kaprodi','pimpinan','admin') NOT NULL,
  prodi          VARCHAR(20)  NULL COMMENT 'Kode prodi (lingkup Kaprodi)',
  status         ENUM('aktif','nonaktif') NOT NULL DEFAULT 'aktif',
  last_login     DATETIME     NULL,
  updated_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE sessions (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  token_hash  CHAR(64)     NOT NULL UNIQUE,
  sidik_sid   VARCHAR(40)  NULL COMMENT 'sid session SIDIK (back-channel logout)',
  access_token TEXT        NULL COMMENT 'Access token SIDIK untuk introspeksi status akun',
  dicek_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at  DATETIME     NOT NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_sessions_sid (sidik_sid),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- State login OIDC sementara (PKCE).
CREATE TABLE oidc_state (
  state          VARCHAR(64)  PRIMARY KEY,
  code_verifier  VARCHAR(128) NOT NULL,
  nonce          VARCHAR(64)  NOT NULL,
  next           VARCHAR(255) NULL,
  expires_at     DATETIME     NOT NULL
) ENGINE=InnoDB;

-- Kelas online 1:1 dengan kelas SIDIK (EL_COURSE, BR-EL-01).
CREATE TABLE courses (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  sidik_kelas_id  INT UNSIGNED NOT NULL UNIQUE,
  kode_kelas      VARCHAR(40)  NOT NULL,
  kode_mk         VARCHAR(15)  NOT NULL,
  nama_mk         VARCHAR(120) NOT NULL,
  nama_kelas      VARCHAR(10)  NOT NULL,
  sks             TINYINT UNSIGNED NOT NULL,
  semester        TINYINT UNSIGNED NOT NULL,
  prodi           VARCHAR(20)  NOT NULL,
  tahun_akademik  CHAR(5)      NOT NULL,
  jadwal          TEXT         NULL COMMENT 'JSON jadwal dari SIDIK',
  status          ENUM('aktif','arsip') NOT NULL DEFAULT 'aktif',
  nilai_terkunci  TINYINT(1)   NOT NULL DEFAULT 0 COMMENT 'FR-EL-20: SIDIK sudah mempublikasikan nilai',
  synced_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE course_teacher (
  course_id      INT UNSIGNED NOT NULL,
  sidik_user_id  INT UNSIGNED NOT NULL,
  nidn           VARCHAR(20)  NULL,
  nama           VARCHAR(120) NOT NULL,
  PRIMARY KEY (course_id, sidik_user_id),
  CONSTRAINT fk_teacher_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Peserta dari KRS disetujui; batal KRS → nonaktif, data tetap tersimpan (BR-EL-02).
CREATE TABLE enrollment (
  course_id      INT UNSIGNED NOT NULL,
  sidik_user_id  INT UNSIGNED NOT NULL,
  nim            VARCHAR(20)  NOT NULL,
  nama           VARCHAR(120) NOT NULL,
  email          VARCHAR(120) NULL,
  status         ENUM('aktif','nonaktif') NOT NULL DEFAULT 'aktif',
  synced_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (course_id, sidik_user_id),
  INDEX idx_enrollment_user (sidik_user_id),
  CONSTRAINT fk_enrollment_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE pertemuan (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  course_id     INT UNSIGNED NOT NULL,
  ke            TINYINT UNSIGNED NOT NULL,
  tanggal       DATE         NULL,
  topik         VARCHAR(160) NULL,
  link_virtual  VARCHAR(255) NULL COMMENT 'Zoom/Google Meet (FR-EL-17)',
  UNIQUE KEY uq_pertemuan (course_id, ke),
  CONSTRAINT fk_pertemuan_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE materi (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  pertemuan_id  INT UNSIGNED NOT NULL,
  judul         VARCHAR(160) NOT NULL,
  tipe          ENUM('berkas','tautan','teks') NOT NULL,
  isi           TEXT         NULL COMMENT 'URL (tautan) atau teks',
  berkas        VARCHAR(80)  NULL,
  berkas_nama   VARCHAR(160) NULL,
  berkas_tipe   VARCHAR(100) NULL,
  ukuran_kb     INT UNSIGNED NULL,
  publish_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  dibuat_oleh   INT UNSIGNED NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_materi_pertemuan FOREIGN KEY (pertemuan_id) REFERENCES pertemuan(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE tugas (
  id                   INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  course_id            INT UNSIGNED NOT NULL,
  pertemuan_id         INT UNSIGNED NULL,
  judul                VARCHAR(160) NOT NULL,
  deskripsi            TEXT         NOT NULL,
  lampiran             VARCHAR(80)  NULL,
  lampiran_nama        VARCHAR(160) NULL,
  tenggat              DATETIME     NOT NULL,
  terima_terlambat     TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '1 = diterima & ditandai terlambat, 0 = ditolak',
  tipe_berkas          VARCHAR(120) NOT NULL DEFAULT 'pdf,doc,docx,ppt,pptx,jpg,png,zip',
  maks_mb              SMALLINT UNSIGNED NOT NULL DEFAULT 10,
  bobot                TINYINT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'Bobot relatif antar tugas',
  dibuat_oleh          INT UNSIGNED NULL,
  created_at           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tugas_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE submission (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tugas_id       INT UNSIGNED NOT NULL,
  sidik_user_id  INT UNSIGNED NOT NULL,
  berkas         VARCHAR(80)  NULL,
  berkas_nama    VARCHAR(160) NULL,
  berkas_tipe    VARCHAR(100) NULL,
  teks           TEXT         NULL,
  versi          SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  submitted_at   DATETIME     NOT NULL,
  terlambat      TINYINT(1)   NOT NULL DEFAULT 0,
  nilai          DECIMAL(5,2) NULL,
  feedback       TEXT         NULL,
  dinilai_oleh   INT UNSIGNED NULL,
  dinilai_at     DATETIME     NULL,
  UNIQUE KEY uq_submission (tugas_id, sidik_user_id),
  CONSTRAINT fk_submission_tugas FOREIGN KEY (tugas_id) REFERENCES tugas(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Bank soal per mata kuliah, dipakai ulang lintas semester (FR-EL-18).
CREATE TABLE bank_soal (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kode_mk      VARCHAR(15)  NOT NULL,
  tipe         ENUM('pg','bs','isian','esai') NOT NULL,
  teks         TEXT         NOT NULL,
  opsi         TEXT         NULL COMMENT 'JSON array teks opsi (pg)',
  kunci        VARCHAR(255) NULL COMMENT 'pg: indeks opsi; bs: benar/salah; isian: jawaban (pisah |)',
  skor         DECIMAL(5,2) NOT NULL DEFAULT 1,
  dibuat_oleh  INT UNSIGNED NULL,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_bank_mk (kode_mk)
) ENGINE=InnoDB;

CREATE TABLE kuis (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  course_id       INT UNSIGNED NOT NULL,
  judul           VARCHAR(160) NOT NULL,
  jenis           ENUM('kuis','uts','uas') NOT NULL DEFAULT 'kuis',
  buka_at         DATETIME     NOT NULL,
  tutup_at        DATETIME     NOT NULL,
  durasi_menit    SMALLINT UNSIGNED NOT NULL,
  acak            TINYINT(1)   NOT NULL DEFAULT 1,
  maks_percobaan  TINYINT UNSIGNED NOT NULL DEFAULT 1,
  syarat_presensi TINYINT(1)   NOT NULL DEFAULT 0 COMMENT 'BR-EL-03: wajib memenuhi presensi minimal',
  dipublikasi     TINYINT(1)   NOT NULL DEFAULT 0,
  dibuat_oleh     INT UNSIGNED NULL,
  updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_kuis_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE kuis_soal (
  kuis_id  INT UNSIGNED NOT NULL,
  soal_id  INT UNSIGNED NOT NULL,
  urutan   SMALLINT UNSIGNED NOT NULL,
  PRIMARY KEY (kuis_id, soal_id),
  CONSTRAINT fk_ks_kuis FOREIGN KEY (kuis_id) REFERENCES kuis(id) ON DELETE CASCADE,
  CONSTRAINT fk_ks_soal FOREIGN KEY (soal_id) REFERENCES bank_soal(id)
) ENGINE=InnoDB;

-- Percobaan kuis: timer di server (batas_at) dan jawaban tersimpan berkala (FR-EL-19, BR-EL-06).
CREATE TABLE attempt (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kuis_id        INT UNSIGNED NOT NULL,
  sidik_user_id  INT UNSIGNED NOT NULL,
  ke             TINYINT UNSIGNED NOT NULL,
  urutan_soal    TEXT         NOT NULL COMMENT 'JSON id soal sesuai urutan (acak)',
  jawaban        MEDIUMTEXT   NULL COMMENT 'JSON soal_id → jawaban',
  mulai_at       DATETIME(3)  NOT NULL,
  batas_at       DATETIME(3)  NOT NULL,
  disimpan_at    DATETIME(3)  NULL,
  selesai_at     DATETIME(3)  NULL,
  skor_otomatis  DECIMAL(6,2) NULL,
  skor_esai      DECIMAL(6,2) NULL,
  nilai_esai     TEXT         NULL COMMENT 'JSON soal_id → skor esai dari dosen',
  skor_maks      DECIMAL(6,2) NULL,
  nilai          DECIMAL(5,2) NULL COMMENT '0–100',
  status         ENUM('berlangsung','selesai','dinilai') NOT NULL DEFAULT 'berlangsung',
  UNIQUE KEY uq_attempt (kuis_id, sidik_user_id, ke),
  CONSTRAINT fk_attempt_kuis FOREIGN KEY (kuis_id) REFERENCES kuis(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Presensi mandiri via kode/QR dengan batas waktu (FR-EL-09).
CREATE TABLE presensi_sesi (
  pertemuan_id    INT UNSIGNED PRIMARY KEY,
  kode            VARCHAR(10)  NOT NULL,
  berlaku_sampai  DATETIME     NOT NULL,
  dibuat_oleh     INT UNSIGNED NULL,
  CONSTRAINT fk_sesi_pertemuan FOREIGN KEY (pertemuan_id) REFERENCES pertemuan(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE presensi (
  pertemuan_id   INT UNSIGNED NOT NULL,
  sidik_user_id  INT UNSIGNED NOT NULL,
  status         ENUM('hadir','izin','sakit','alpa') NOT NULL,
  metode         ENUM('manual','kode') NOT NULL,
  waktu          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (pertemuan_id, sidik_user_id),
  CONSTRAINT fk_presensi_pertemuan FOREIGN KEY (pertemuan_id) REFERENCES pertemuan(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE forum_topik (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  course_id     INT UNSIGNED NOT NULL,
  pertemuan_id  INT UNSIGNED NULL,
  judul         VARCHAR(160) NOT NULL,
  isi           TEXT         NOT NULL,
  penulis_id    INT UNSIGNED NOT NULL COMMENT 'users.id',
  disematkan    TINYINT(1)   NOT NULL DEFAULT 0,
  ditutup       TINYINT(1)   NOT NULL DEFAULT 0,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_topik_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE forum_post (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  topik_id    INT UNSIGNED NOT NULL,
  parent_id   INT UNSIGNED NULL COMMENT 'Balasan berjenjang',
  isi         TEXT         NOT NULL,
  penulis_id  INT UNSIGNED NOT NULL,
  dihapus     TINYINT(1)   NOT NULL DEFAULT 0,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_post_topik FOREIGN KEY (topik_id) REFERENCES forum_topik(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Bobot komponen nilai per kelas; total wajib 100% sebelum kirim nilai (BR-EL-04).
CREATE TABLE komponen_nilai (
  course_id  INT UNSIGNED NOT NULL,
  komponen   ENUM('tugas','kuis','presensi','uts','uas') NOT NULL,
  bobot      TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (course_id, komponen),
  CONSTRAINT fk_komponen_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Nilai komponen yang diinput dosen langsung (mis. UTS/UAS luring), menggantikan hasil otomatis.
CREATE TABLE nilai_manual (
  course_id      INT UNSIGNED NOT NULL,
  sidik_user_id  INT UNSIGNED NOT NULL,
  komponen       ENUM('tugas','kuis','presensi','uts','uas') NOT NULL,
  nilai          DECIMAL(5,2) NOT NULL,
  PRIMARY KEY (course_id, sidik_user_id, komponen),
  CONSTRAINT fk_nm_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE grade_submission (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  course_id        INT UNSIGNED NOT NULL,
  idempotency_key  VARCHAR(100) NOT NULL UNIQUE,
  status           ENUM('terkirim','diterima','ditolak') NOT NULL,
  jumlah           SMALLINT UNSIGNED NOT NULL,
  respons          TEXT         NULL,
  dikirim_oleh     INT UNSIGNED NULL,
  created_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_grade_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE sync_log (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tipe        VARCHAR(40)  NOT NULL COMMENT 'kelas, peserta, nilai, webhook, presensi',
  ref         VARCHAR(80)  NULL,
  status      ENUM('sukses','gagal') NOT NULL,
  pesan       VARCHAR(500) NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_sync_tipe (tipe, created_at)
) ENGINE=InnoDB;

CREATE TABLE notifikasi (
  id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  sidik_user_id  INT UNSIGNED NOT NULL,
  judul          VARCHAR(160) NOT NULL,
  pesan          VARCHAR(255) NOT NULL,
  tautan         VARCHAR(255) NULL,
  dibaca_at      DATETIME     NULL,
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notif_user (sidik_user_id, dibaca_at)
) ENGINE=InnoDB;

-- Audit perubahan nilai & pengaturan kuis (FR-EL-24).
CREATE TABLE audit_log (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NULL,
  aksi        VARCHAR(50)  NOT NULL,
  keterangan  VARCHAR(255) NULL,
  data        TEXT         NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_aksi (aksi, created_at)
) ENGINE=InnoDB;

-- Konfigurasi (FR-EL-22).
INSERT INTO pengaturan (kunci, nilai, keterangan) VALUES
  ('nama_aplikasi', 'E-Learning', 'Nama aplikasi'),
  ('nama_institusi', 'Institut Agama Islam Sukabumi', 'Nama institusi'),
  ('logo', '/logo-iais.png', 'Logo'),
  ('jumlah_pertemuan', '16', 'Jumlah pertemuan default per kelas'),
  ('bobot_default', 'tugas:20,kuis:10,presensi:10,uts:25,uas:35', 'Bobot komponen default (total 100)'),
  ('maks_unggah_mb', '20', 'Batas ukuran unggahan materi (MB, NFR-14)'),
  ('tipe_berkas_materi', 'pdf,ppt,pptx,doc,docx,xls,xlsx,jpg,png,zip,mp4', 'Ekstensi materi yang diizinkan'),
  ('presensi_minimal_persen', '75', 'Presensi minimal untuk mengikuti UAS (BR-EL-03)'),
  ('presensi_kode_menit', '15', 'Masa berlaku kode presensi (menit)'),
  ('autosave_detik', '15', 'Interval autosave jawaban kuis (detik)'),
  ('arsip_semester', '2', 'Kelas tetap dapat diakses sebagai arsip selama N semester (BR-EL-07)');

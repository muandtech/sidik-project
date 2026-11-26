-- =====================================================================
-- SIDIK — Migrasi Sprint 4 untuk database yang sudah berisi data (tanpa menghapus tabel).
--   npm run db:migrasi-sprint4
-- Database baru cukup npm run db:setup (schema.sql sudah memuat perubahan ini).
-- Jalankan sekali; perintah ALTER akan gagal bila kolom sudah ada.
-- =====================================================================

SET time_zone = '+07:00';

ALTER TABLE mahasiswa ADD COLUMN foto_berkas VARCHAR(80) NULL AFTER foto,
  ADD COLUMN golongan_ukt_id INT UNSIGNED NULL AFTER boleh_krs,
  ADD COLUMN dispensasi_krs TINYINT(1) NOT NULL DEFAULT 0 AFTER golongan_ukt_id;
ALTER TABLE tagihan
  ADD COLUMN tahun_akademik_id INT UNSIGNED NULL,
  ADD COLUMN status_terbit ENUM('draf','terbit','batal') NOT NULL DEFAULT 'terbit',
  ADD COLUMN alasan_batal VARCHAR(255) NULL,
  ADD COLUMN diterbitkan_at DATETIME NULL,
  ADD COLUMN kunci_aktif TINYINT AS (IF(status_terbit = 'batal', NULL, 1)) STORED;
ALTER TABLE tagihan DROP INDEX uq_tagihan_semester, ADD UNIQUE KEY uq_tagihan_semester (mahasiswa_id, semester_ke, kunci_aktif);

CREATE TABLE IF NOT EXISTS golongan_ukt (
  id     INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kode   VARCHAR(10)  NOT NULL UNIQUE,
  nama   VARCHAR(80)  NOT NULL,
  aktif  TINYINT(1)   NOT NULL DEFAULT 1
) ENGINE=InnoDB;

-- Riwayat tarif: baris tidak diubah; tarif berlaku = baris terbaru per (prodi, angkatan, golongan).
CREATE TABLE IF NOT EXISTS tarif_ukt (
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
CREATE TABLE IF NOT EXISTS jenis_biaya (
  id        INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kode      VARCHAR(20)  NOT NULL UNIQUE,
  nama      VARCHAR(80)  NOT NULL,
  nominal   DECIMAL(12,0) NOT NULL,
  semester  TINYINT UNSIGNED NULL COMMENT 'Hanya untuk mahasiswa semester ini (NULL = semua)',
  aktif     TINYINT(1)   NOT NULL DEFAULT 1
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tagihan_komponen (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tagihan_id  INT UNSIGNED NOT NULL,
  nama        VARCHAR(80)  NOT NULL,
  jumlah      DECIMAL(12,0) NOT NULL,
  CONSTRAINT fk_komponen_tagihan FOREIGN KEY (tagihan_id) REFERENCES tagihan(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Notifikasi keluar via email/WhatsApp (FR-LAY-05) dan jejak pengingat tagihan H-7/H-3/H-1 (FR-KEU-12).
CREATE TABLE IF NOT EXISTS notifikasi_keluar (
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

CREATE TABLE IF NOT EXISTS pengingat_terkirim (
  kunci       VARCHAR(60) PRIMARY KEY COMMENT 'mis. termin-12-H3 / tagihan-8-H7',
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Pengajuan cicilan/keringanan/dispensasi oleh mahasiswa (FR-KEU-08/09, SD-S4-08).
CREATE TABLE IF NOT EXISTS pengajuan_keringanan (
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
CREATE TABLE IF NOT EXISTS pembayaran_online (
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

CREATE TABLE IF NOT EXISTS callback_log (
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
CREATE TABLE IF NOT EXISTS rekonsiliasi (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nama_berkas     VARCHAR(160) NOT NULL,
  jumlah_baris    INT UNSIGNED NOT NULL,
  cocok           INT UNSIGNED NOT NULL,
  selisih         INT UNSIGNED NOT NULL,
  total_settlement DECIMAL(14,0) NOT NULL,
  dibuat_oleh     INT UNSIGNED NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rekonsiliasi_selisih (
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
CREATE TABLE IF NOT EXISTS jenis_surat (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kode             VARCHAR(20)  NOT NULL UNIQUE COMMENT 'Dipakai di nomor surat',
  nama             VARCHAR(120) NOT NULL,
  template         TEXT         NOT NULL,
  perlu_keperluan  TINYINT(1)   NOT NULL DEFAULT 1,
  aktif            TINYINT(1)   NOT NULL DEFAULT 1
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS pengajuan_surat (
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
CREATE TABLE IF NOT EXISTS riwayat_status_mahasiswa (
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

CREATE TABLE IF NOT EXISTS pengajuan_cuti (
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
CREATE TABLE IF NOT EXISTS pddikti_ekspor (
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
CREATE TABLE IF NOT EXISTS pengajuan_perubahan_data (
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

INSERT IGNORE INTO golongan_ukt (kode, nama) VALUES
  ('I', 'Golongan I'), ('II', 'Golongan II'), ('III', 'Golongan III'), ('IV', 'Golongan IV'), ('V', 'Golongan V');

INSERT IGNORE INTO pengaturan (kunci, nilai, keterangan) VALUES
  ('ukt_tarif_cuti_persen', '25', 'Tagihan mahasiswa cuti = persen dari UKT golongannya (SD-S4-02)'),
  ('krs_minimal_termin_lunas', '1', 'Jumlah termin cicilan lunas minimal agar KRS terbuka otomatis (BR-SD-02, FR-KEU-08)'),
  ('denda_aktif', '0', 'Denda keterlambatan (FR-KEU-15) — nonaktif sampai ada keputusan pimpinan/yayasan');

UPDATE fitur SET status = 'tersedia', rute = '/keuangan/keringanan' WHERE slug = 'keringanan-ukt';

INSERT IGNORE INTO jenis_surat (kode, nama, template, perlu_keperluan) VALUES
  ('SKAK', 'Surat Keterangan Aktif Kuliah',
   'Yang bertanda tangan di bawah ini menerangkan bahwa:\n\nNama: {{nama}}\nNIM: {{nim}}\nTempat, tanggal lahir: {{tempat_lahir}}, {{tanggal_lahir}}\nProgram Studi: {{prodi}}\nFakultas: {{fakultas}}\n\nadalah benar mahasiswa aktif {{institusi}} pada semester {{semester}} tahun akademik {{tahun_akademik}}.\n\nSurat keterangan ini dibuat untuk keperluan {{keperluan}}.', 1),
  ('SKTOR', 'Surat Keterangan Kuliah (Tunjangan Orang Tua)',
   'Yang bertanda tangan di bawah ini menerangkan bahwa:\n\nNama: {{nama}}\nNIM: {{nim}}\nProgram Studi: {{prodi}}\nAngkatan: {{angkatan}}\n\nmasih terdaftar dan aktif mengikuti perkuliahan di {{institusi}} pada semester {{semester}} tahun akademik {{tahun_akademik}}. Surat ini diberikan untuk melengkapi persyaratan {{keperluan}}.', 1),
  ('SREK', 'Surat Rekomendasi',
   'Pimpinan {{institusi}} dengan ini memberikan rekomendasi kepada:\n\nNama: {{nama}}\nNIM: {{nim}}\nProgram Studi: {{prodi}}\nIPK: {{ipk}}\n\nuntuk mengikuti {{keperluan}}. Yang bersangkutan berkelakuan baik dan aktif dalam kegiatan akademik.', 1);
UPDATE fitur SET status = 'tersedia', rute = '/layanan/surat' WHERE slug IN ('permintaan-surat', 'lacak-surat');
INSERT IGNORE INTO fitur (slug, nama, deskripsi, status, rute, rencana_sprint) VALUES
  ('cuti-akademik', 'Cuti Akademik', 'Pengajuan cuti akademik dengan persetujuan BAAK.', 'tersedia', '/akademik/cuti', 4),
  ('kartu-ujian', 'Kartu Ujian', 'Kartu ujian UTS/UAS dari KRS yang disetujui.', 'tersedia', '/akademik/kartu-ujian', 4);
INSERT IGNORE INTO menu (id, grup, parent_id, label, ikon, fitur_slug, urutan) VALUES
  (45, 'sidebar', 30, 'Cuti Akademik', NULL, 'cuti-akademik', 5),
  (46, 'sidebar', 35, 'Kartu Ujian', NULL, 'kartu-ujian', 3);
UPDATE fitur SET status = 'tersedia', rute = '/biodata/ubah' WHERE slug = 'ajukan-perubahan-data';

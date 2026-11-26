-- =====================================================================
-- SIDIK — Migrasi: Konfirmasi Pembayaran Manual (FR-KEU-07)
-- Untuk database yang sudah berisi data (tanpa menghapus tabel lain):
--   node --env-file-if-exists=.env.local scripts/db.mjs migrasi-konfirmasi-pembayaran
-- Database baru cukup memakai npm run db:setup (schema.sql sudah memuat tabel ini).
-- Aman dijalankan lebih dari sekali.
-- =====================================================================

SET time_zone = '+07:00';

-- Konfirmasi pembayaran manual dari mahasiswa (FR-KEU-07): bukti transfer per tagihan bayar sekaligus
-- (termin_id NULL) atau per termin cicilan. Admin Keuangan menerima (tagihan/termin langsung di-ACC lunas)
-- atau menolak dengan alasan. Berkas bukti disimpan di luar folder public (lihat BUKTI_BAYAR_DIR).
CREATE TABLE IF NOT EXISTS konfirmasi_pembayaran (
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

INSERT IGNORE INTO pengaturan (kunci, nilai, keterangan) VALUES
  ('konfirmasi_metode_bayar', 'Transfer Manual,Setor Tunai via Bank', 'Pilihan metode bayar saat mahasiswa mengirim konfirmasi pembayaran, dipisah koma'),
  ('konfirmasi_rekening_tujuan',
   'Rekening resmi kampus belum diatur. Hubungi Bagian Keuangan sebelum melakukan transfer.',
   'Rekening tujuan transfer yang ditampilkan di halaman Konfirmasi Pembayaran (satu rekening per baris)'),
  ('konfirmasi_maks_berkas_mb', '2', 'Ukuran maksimal berkas bukti transfer (MB). Jangan melebihi batas serverActions.bodySizeLimit di next.config.ts');

UPDATE pengaturan
   SET nilai = 'Sudah tersedia: Biodata, Tagihan & Keuangan, dan Konfirmasi Pembayaran'
 WHERE kunci = 'coming_soon_catatan' AND nilai = 'Tersedia di Sprint 1: Biodata dan Tagihan & Keuangan';

UPDATE fitur SET status = 'tersedia', rute = '/keuangan/konfirmasi' WHERE slug = 'konfirmasi-pembayaran';

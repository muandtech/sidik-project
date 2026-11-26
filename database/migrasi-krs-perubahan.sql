-- =====================================================================
-- SIDIK — Migrasi: Pengajuan Tambah/Batal KRS (disetujui Kaprodi)
-- Untuk database yang sudah berisi data (tanpa menghapus tabel lain):
--   npm run db:migrasi-krs
-- Database baru cukup memakai npm run db:setup (schema.sql sudah memuat tabel ini).
-- Aman dijalankan lebih dari sekali.
-- =====================================================================

SET time_zone = '+07:00';

-- KRS yang sudah disetujui tidak diubah sampai Kaprodi menyetujui usulan perubahannya.
CREATE TABLE IF NOT EXISTS krs_perubahan (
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
CREATE TABLE IF NOT EXISTS krs_perubahan_detail (
  perubahan_id  INT UNSIGNED NOT NULL,
  kelas_id      INT UNSIGNED NOT NULL,
  PRIMARY KEY (perubahan_id, kelas_id),
  CONSTRAINT fk_krspd_p     FOREIGN KEY (perubahan_id) REFERENCES krs_perubahan(id) ON DELETE CASCADE,
  CONSTRAINT fk_krspd_kelas FOREIGN KEY (kelas_id)     REFERENCES kelas(id)
) ENGINE=InnoDB;

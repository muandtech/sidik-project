import "server-only";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";

/**
 * FR-KEU-11 / BR-SD-02: akses KRS terbuka otomatis bila tagihan semester aktif berstatus Lunas,
 * cicilan tahap minimal terpenuhi, atau mahasiswa mendapat dispensasi. Dipanggil setiap status bayar berubah.
 * Mengembalikan true bila akses berubah dari tertutup menjadi terbuka.
 */
export async function perbaruiAksesKrs(conn: PoolConnection, mahasiswaId: number) {
  const [[m]] = await conn.query<RowDataPacket[]>(
    `SELECT m.boleh_krs, m.dispensasi_krs, m.user_id,
            (SELECT CAST(nilai AS UNSIGNED) FROM pengaturan WHERE kunci = 'krs_minimal_termin_lunas') AS min_termin,
            t.id AS tagihan_id, t.status,
            (SELECT COUNT(*) FROM tagihan_termin tt WHERE tt.tagihan_id = t.id) AS jumlah_termin,
            (SELECT COUNT(*) FROM tagihan_termin tt WHERE tt.tagihan_id = t.id AND tt.status = 'lunas') AS termin_lunas
       FROM mahasiswa m
       LEFT JOIN tahun_akademik ta ON ta.aktif = 1
       LEFT JOIN tagihan t ON t.mahasiswa_id = m.id AND t.status_terbit = 'terbit'
            AND t.tahun_akademik = ta.tahun AND t.periode = ta.periode
      WHERE m.id = ?
      ORDER BY t.id DESC LIMIT 1`,
    [mahasiswaId],
  );
  if (!m) return false;
  const minTermin = Math.max(1, Number(m.min_termin) || 1);
  const bayar =
    m.status === "lunas" || (Number(m.jumlah_termin) > 0 && Number(m.termin_lunas) >= Math.min(minTermin, Number(m.jumlah_termin)));
  const boleh = bayar || Boolean(m.dispensasi_krs) ? 1 : 0;
  if (boleh === Number(m.boleh_krs)) return false;
  await conn.execute("UPDATE mahasiswa SET boleh_krs = ? WHERE id = ?", [boleh, mahasiswaId]);
  await conn.execute("INSERT INTO notifikasi (user_id, judul, pesan, tipe, tautan) VALUES (?, ?, ?, ?, '/akademik/krs')", [
    m.user_id,
    boleh ? "KRS Dapat Diisi" : "Akses KRS Ditutup",
    boleh ? "Pembayaran Anda telah memenuhi syarat. Silakan isi KRS." : "Status pembayaran berubah sehingga akses KRS ditutup. Periksa tagihan Anda.",
    boleh ? "info" : "peringatan",
  ]);
  return boleh === 1;
}

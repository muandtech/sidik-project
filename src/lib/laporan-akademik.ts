import "server-only";
import { query } from "@/lib/db";

// Dashboard eksekutif & laporan akademik (FR-ADM-05/06): angka per prodi pada satu tahun akademik.

export type BarisProdi = {
  prodi_id: number;
  prodi: string;
  aktif: number;
  cuti: number;
  krs_disetujui: number;
  krs_menunggu: number;
  krs_draf: number;
  ipk_rata: string | null;
  ipk_bawah: number;
  tagihan: string;
  diterima: string;
  menunggak: number;
  kelas: number;
  kelas_terpublikasi: number;
  hadir_persen: string | null;
};

export async function laporanPerProdi(taId: number, prodiId: number | null) {
  return query<BarisProdi>(
    `SELECT p.id AS prodi_id, CONCAT(p.jenjang, ' ', p.nama) AS prodi,
            (SELECT COUNT(*) FROM mahasiswa m WHERE m.prodi_id = p.id AND m.status_akademik = 'aktif') AS aktif,
            (SELECT COUNT(*) FROM mahasiswa m WHERE m.prodi_id = p.id AND m.status_akademik = 'cuti') AS cuti,
            (SELECT COUNT(*) FROM krs k JOIN mahasiswa m ON m.id = k.mahasiswa_id WHERE m.prodi_id = p.id AND k.tahun_akademik_id = ta.id AND k.status = 'disetujui') AS krs_disetujui,
            (SELECT COUNT(*) FROM krs k JOIN mahasiswa m ON m.id = k.mahasiswa_id WHERE m.prodi_id = p.id AND k.tahun_akademik_id = ta.id AND k.status = 'diajukan') AS krs_menunggu,
            (SELECT COUNT(*) FROM krs k JOIN mahasiswa m ON m.id = k.mahasiswa_id WHERE m.prodi_id = p.id AND k.tahun_akademik_id = ta.id AND k.status IN ('draf','ditolak')) AS krs_draf,
            (SELECT ROUND(AVG(m.ipk), 2) FROM mahasiswa m WHERE m.prodi_id = p.id AND m.status_akademik = 'aktif' AND m.ipk IS NOT NULL) AS ipk_rata,
            (SELECT COUNT(*) FROM mahasiswa m WHERE m.prodi_id = p.id AND m.status_akademik = 'aktif' AND m.ipk < 2.5) AS ipk_bawah,
            (SELECT COALESCE(SUM(t.jumlah), 0) FROM tagihan t JOIN mahasiswa m ON m.id = t.mahasiswa_id
              WHERE m.prodi_id = p.id AND t.status_terbit = 'terbit' AND t.tahun_akademik = ta.tahun AND t.periode = ta.periode) AS tagihan,
            (SELECT COALESCE(SUM(t.dibayar), 0) FROM tagihan t JOIN mahasiswa m ON m.id = t.mahasiswa_id
              WHERE m.prodi_id = p.id AND t.status_terbit = 'terbit' AND t.tahun_akademik = ta.tahun AND t.periode = ta.periode) AS diterima,
            (SELECT COUNT(DISTINCT t.id) FROM tagihan t JOIN mahasiswa m ON m.id = t.mahasiswa_id
              LEFT JOIN tagihan_termin tt ON tt.tagihan_id = t.id AND tt.status = 'belum_bayar' AND tt.jatuh_tempo < CURDATE()
              WHERE m.prodi_id = p.id AND t.status_terbit = 'terbit' AND t.status <> 'lunas' AND t.tahun_akademik = ta.tahun AND t.periode = ta.periode
                AND (tt.id IS NOT NULL OR (t.jatuh_tempo < CURDATE() AND NOT EXISTS (SELECT 1 FROM tagihan_termin x WHERE x.tagihan_id = t.id)))) AS menunggak,
            (SELECT COUNT(*) FROM kelas kl JOIN mata_kuliah mk ON mk.id = kl.mk_id JOIN kurikulum ku ON ku.id = mk.kurikulum_id
              WHERE ku.prodi_id = p.id AND kl.tahun_akademik_id = ta.id) AS kelas,
            (SELECT COUNT(*) FROM kelas kl JOIN mata_kuliah mk ON mk.id = kl.mk_id JOIN kurikulum ku ON ku.id = mk.kurikulum_id
              WHERE ku.prodi_id = p.id AND kl.tahun_akademik_id = ta.id
                AND EXISTS (SELECT 1 FROM krs_detail kd JOIN nilai n ON n.krs_detail_id = kd.id WHERE kd.kelas_id = kl.id AND n.status = 'dipublikasi')) AS kelas_terpublikasi,
            (SELECT ROUND(SUM(rp.hadir) / NULLIF(SUM(rp.total), 0) * 100, 1) FROM rekap_presensi rp JOIN krs_detail kd ON kd.id = rp.krs_detail_id
              JOIN kelas kl ON kl.id = kd.kelas_id JOIN mata_kuliah mk ON mk.id = kl.mk_id JOIN kurikulum ku ON ku.id = mk.kurikulum_id
              WHERE ku.prodi_id = p.id AND kl.tahun_akademik_id = ta.id) AS hadir_persen
       FROM prodi p JOIN tahun_akademik ta ON ta.id = ?
      WHERE p.aktif = 1 ${prodiId ? "AND p.id = ?" : ""}
      ORDER BY p.nama`,
    prodiId ? [taId, prodiId] : [taId],
  );
}

export function sebaranIpk(prodiId: number | null) {
  return query<{ rentang: string; n: number }>(
    `SELECT CASE WHEN ipk IS NULL THEN 'Belum ada' WHEN ipk >= 3.5 THEN '≥ 3,50' WHEN ipk >= 3 THEN '3,00–3,49'
                 WHEN ipk >= 2.5 THEN '2,50–2,99' WHEN ipk >= 2 THEN '2,00–2,49' ELSE '< 2,00' END AS rentang, COUNT(*) AS n
       FROM mahasiswa WHERE status_akademik = 'aktif' ${prodiId ? "AND prodi_id = ?" : ""}
      GROUP BY rentang ORDER BY MIN(COALESCE(ipk, -1)) DESC`,
    prodiId ? [prodiId] : [],
  );
}

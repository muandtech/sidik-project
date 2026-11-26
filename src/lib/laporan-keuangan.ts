import "server-only";
import { query } from "@/lib/db";

// Laporan keuangan (FR-KEU-14): rekap per prodi, golongan, metode bayar, dan daftar tunggakan.

export type FilterLaporan = { tahun: string; periode: string; prodiId: number; golonganId: number };

function where(f: FilterLaporan, alias = "t") {
  const s = [`${alias}.status_terbit = 'terbit'`];
  const p: unknown[] = [];
  if (f.tahun) {
    s.push(`${alias}.tahun_akademik = ?`);
    p.push(f.tahun);
  }
  if (f.periode) {
    s.push(`${alias}.periode = ?`);
    p.push(f.periode);
  }
  if (f.prodiId) {
    s.push("m.prodi_id = ?");
    p.push(f.prodiId);
  }
  if (f.golonganId) {
    s.push("m.golongan_ukt_id = ?");
    p.push(f.golonganId);
  }
  return { sql: s.join(" AND "), p };
}

export type Rekap = { label: string; mahasiswa: number; tagihan: string; diterima: string; sisa: string };

export async function rekapPer(f: FilterLaporan, dimensi: "prodi" | "golongan") {
  const w = where(f);
  const kolom = dimensi === "prodi" ? "CONCAT(pr.jenjang, ' ', pr.nama)" : "COALESCE(g.kode, 'Tanpa golongan')";
  return query<Rekap>(
    `SELECT ${kolom} AS label, COUNT(DISTINCT t.mahasiswa_id) AS mahasiswa, SUM(t.jumlah) AS tagihan, SUM(t.dibayar) AS diterima,
            SUM(t.jumlah - t.dibayar) AS sisa
       FROM tagihan t JOIN mahasiswa m ON m.id = t.mahasiswa_id JOIN prodi pr ON pr.id = m.prodi_id
       LEFT JOIN golongan_ukt g ON g.id = m.golongan_ukt_id
      WHERE ${w.sql} GROUP BY label ORDER BY label`,
    w.p,
  );
}

/** Penerimaan per metode bayar dari tagihan bayar sekaligus dan termin cicilan yang lunas. */
export async function rekapMetode(f: FilterLaporan) {
  const w = where(f);
  return query<{ label: string; transaksi: number; diterima: string }>(
    `SELECT metode AS label, COUNT(*) AS transaksi, SUM(jumlah) AS diterima FROM (
        SELECT COALESCE(t.metode_bayar, '-') AS metode, t.jumlah FROM tagihan t JOIN mahasiswa m ON m.id = t.mahasiswa_id
         WHERE ${w.sql} AND t.status = 'lunas' AND NOT EXISTS (SELECT 1 FROM tagihan_termin x WHERE x.tagihan_id = t.id)
        UNION ALL
        SELECT COALESCE(tt.metode_bayar, '-'), tt.jumlah FROM tagihan_termin tt JOIN tagihan t ON t.id = tt.tagihan_id
          JOIN mahasiswa m ON m.id = t.mahasiswa_id WHERE ${w.sql} AND tt.status = 'lunas'
     ) x GROUP BY metode ORDER BY diterima DESC`,
    [...w.p, ...w.p],
  );
}

export type Tunggakan = { nim: string; nama: string; prodi: string; golongan: string | null; no_tagihan: string; semester: string; jatuh_tempo: string; tunggakan: string; hp: string | null };

/** BR-SD-16: termin/tagihan belum lunas yang lewat jatuh tempo. */
export async function daftarTunggakan(f: FilterLaporan) {
  const w = where(f);
  return query<Tunggakan>(
    `SELECT m.nim, m.nama, pr.nama AS prodi, g.kode AS golongan, t.no_tagihan, CONCAT(t.periode, ' ', t.tahun_akademik) AS semester,
            MIN(COALESCE(tt.jatuh_tempo, t.jatuh_tempo)) AS jatuh_tempo,
            SUM(COALESCE(tt.jumlah, t.jumlah - t.dibayar)) AS tunggakan, m.no_hp AS hp
       FROM tagihan t JOIN mahasiswa m ON m.id = t.mahasiswa_id JOIN prodi pr ON pr.id = m.prodi_id
       LEFT JOIN golongan_ukt g ON g.id = m.golongan_ukt_id
       LEFT JOIN tagihan_termin tt ON tt.tagihan_id = t.id AND tt.status = 'belum_bayar' AND tt.jatuh_tempo < CURDATE()
      WHERE ${w.sql} AND t.status <> 'lunas'
        AND (tt.id IS NOT NULL OR (NOT EXISTS (SELECT 1 FROM tagihan_termin x WHERE x.tagihan_id = t.id) AND t.jatuh_tempo < CURDATE()))
      GROUP BY t.id ORDER BY tunggakan DESC`,
    w.p,
  );
}

export function getOpsiLaporan() {
  return Promise.all([
    query<{ tahun_akademik: string; periode: string }>("SELECT DISTINCT tahun_akademik, periode FROM tagihan WHERE status_terbit = 'terbit' ORDER BY tahun_akademik DESC, periode DESC"),
    query<{ id: number; nama: string }>("SELECT id, CONCAT(jenjang, ' ', nama) AS nama FROM prodi ORDER BY nama"),
    query<{ id: number; kode: string }>("SELECT id, kode FROM golongan_ukt ORDER BY kode"),
  ]);
}

export function bacaFilter(params: Record<string, string | string[] | undefined>): FilterLaporan {
  const s = (k: string) => (Array.isArray(params[k]) ? params[k]![0] : (params[k] as string | undefined)) ?? "";
  const [tahun, periode] = s("semester").split("|");
  return { tahun: tahun ?? "", periode: periode ?? "", prodiId: Number(s("prodi")) || 0, golonganId: Number(s("golongan")) || 0 };
}

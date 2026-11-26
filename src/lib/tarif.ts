import "server-only";
import { query } from "@/lib/db";
import { getPengaturan } from "@/lib/konfigurasi";
import type { TahunAkademik } from "@/lib/akademik";

// Golongan & tarif UKT (FR-KEU-01/02) dan perhitungan tagihan semester (FR-KEU-04).

export type TarifBerlaku = { prodi_id: number; angkatan: number; golongan_id: number; nominal: string; berlaku_sejak: string };

/** Tarif berlaku = baris terbaru per (prodi, angkatan, golongan); baris lama tetap disimpan sebagai riwayat. */
export function getTarifBerlaku() {
  return query<TarifBerlaku & { prodi: string; golongan: string; id: number }>(
    `SELECT t.id, t.prodi_id, t.angkatan, t.golongan_id, t.nominal, t.berlaku_sejak, p.nama AS prodi, g.kode AS golongan
       FROM tarif_ukt t JOIN prodi p ON p.id = t.prodi_id JOIN golongan_ukt g ON g.id = t.golongan_id
      WHERE t.id = (SELECT t2.id FROM tarif_ukt t2 WHERE t2.prodi_id = t.prodi_id AND t2.angkatan = t.angkatan
                      AND t2.golongan_id = t.golongan_id ORDER BY t2.berlaku_sejak DESC, t2.id DESC LIMIT 1)
      ORDER BY p.nama, t.angkatan DESC, g.kode`,
  );
}

export type JenisBiaya = { id: number; kode: string; nama: string; nominal: string; semester: number | null; aktif: number };

export function getJenisBiaya() {
  return query<JenisBiaya>("SELECT id, kode, nama, nominal, semester, aktif FROM jenis_biaya ORDER BY kode");
}

export type BarisPratinjau = {
  mahasiswa_id: number;
  nim: string;
  nama: string;
  prodi: string;
  angkatan: number;
  semester: number;
  status_akademik: "aktif" | "cuti";
  golongan: string | null;
  komponen: { nama: string; jumlah: number }[];
  total: number;
  masalah: string | null;
  sudahAda: boolean;
};

/**
 * Pratinjau tagihan semester untuk mahasiswa aktif & cuti (SD-S4-02).
 * Mahasiswa cuti dikenai persentase tarif cuti dari UKT golongannya; jenis biaya tambahan sesuai semester.
 */
export async function hitungPratinjau(ta: TahunAkademik, jenisBiayaIds: number[]): Promise<BarisPratinjau[]> {
  const [mhs, tarif, biaya, pengaturan] = await Promise.all([
    query<{
      id: number;
      nim: string;
      nama: string;
      prodi_id: number;
      prodi: string;
      angkatan: number;
      semester: number;
      status_akademik: "aktif" | "cuti";
      golongan_ukt_id: number | null;
      golongan: string | null;
      ada: number;
    }>(
      `SELECT m.id, m.nim, m.nama, m.prodi_id, p.nama AS prodi, m.angkatan, m.semester, m.status_akademik, m.golongan_ukt_id,
              g.kode AS golongan,
              EXISTS (SELECT 1 FROM tagihan t WHERE t.mahasiswa_id = m.id AND t.semester_ke = m.semester AND t.status_terbit <> 'batal') AS ada
         FROM mahasiswa m JOIN prodi p ON p.id = m.prodi_id LEFT JOIN golongan_ukt g ON g.id = m.golongan_ukt_id
        WHERE m.status_akademik IN ('aktif', 'cuti')
        ORDER BY p.nama, m.angkatan DESC, m.nim`,
    ),
    getTarifBerlaku(),
    getJenisBiaya(),
    getPengaturan(),
  ]);
  const persenCuti = Number(pengaturan.ukt_tarif_cuti_persen ?? 25);
  const dipilih = biaya.filter((b) => b.aktif && jenisBiayaIds.includes(b.id));

  return mhs.map((m) => {
    const t = tarif.find((x) => x.prodi_id === m.prodi_id && x.angkatan === m.angkatan && x.golongan_id === m.golongan_ukt_id);
    const komponen: { nama: string; jumlah: number }[] = [];
    let masalah: string | null = null;
    if (!m.golongan_ukt_id) masalah = "Golongan UKT belum ditetapkan";
    else if (!t) masalah = `Tarif ${m.prodi} angkatan ${m.angkatan} golongan ${m.golongan} belum diatur`;
    else if (m.status_akademik === "cuti") {
      komponen.push({ nama: `Biaya Cuti Akademik (${persenCuti}% UKT)`, jumlah: Math.round((Number(t.nominal) * persenCuti) / 100) });
    } else {
      komponen.push({ nama: `UKT Golongan ${m.golongan}`, jumlah: Number(t.nominal) });
      for (const b of dipilih.filter((b) => b.semester === null || b.semester === m.semester)) {
        komponen.push({ nama: b.nama, jumlah: Number(b.nominal) });
      }
    }
    return {
      mahasiswa_id: m.id,
      nim: m.nim,
      nama: m.nama,
      prodi: m.prodi,
      angkatan: m.angkatan,
      semester: m.semester,
      status_akademik: m.status_akademik,
      golongan: m.golongan,
      komponen,
      total: komponen.reduce((n, k) => n + k.jumlah, 0),
      masalah,
      sudahAda: Boolean(m.ada),
    };
  });
}

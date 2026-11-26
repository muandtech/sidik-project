"use server";

import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { GagalAksi, idDari, jalankan, tanggal, teks, type AksiState } from "@/lib/aksi";
import { getTahunAktif } from "@/lib/akademik";
import { catatAudit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { hitungUlangTerisi } from "@/lib/krs";
import { kirimNotifikasi } from "@/lib/notifikasi";
import { requireIzin } from "@/lib/rbac";

const STATUS = ["aktif", "cuti", "nonaktif", "lulus", "keluar"] as const;

/**
 * FR-AK-18: mengubah status mahasiswa dengan tanggal efektif & alasan. Selain "aktif", KRS semester aktif yang
 * belum disetujui dibatalkan (kursi dilepas) karena status memengaruhi akses KRS dan tarif tagihan.
 */
async function terapkanStatus(conn: PoolConnection, mahasiswaId: number, baru: (typeof STATUS)[number], efektif: string, alasan: string, oleh: number) {
  const [[m]] = await conn.query<RowDataPacket[]>("SELECT status_akademik, user_id, nama FROM mahasiswa WHERE id = ? FOR UPDATE", [mahasiswaId]);
  if (!m) throw new GagalAksi("Mahasiswa tidak ditemukan.");
  if (m.status_akademik === baru) throw new GagalAksi(`Status ${m.nama} sudah ${baru}.`);
  await conn.execute("UPDATE mahasiswa SET status_akademik = ? WHERE id = ?", [baru, mahasiswaId]);
  await conn.execute(
    "INSERT INTO riwayat_status_mahasiswa (mahasiswa_id, status_lama, status_baru, tanggal_efektif, alasan, oleh) VALUES (?, ?, ?, ?, ?, ?)",
    [mahasiswaId, m.status_akademik, baru, efektif, alasan || null, oleh],
  );
  if (baru !== "aktif") {
    const ta = await getTahunAktif();
    const [krs] = await conn.query<RowDataPacket[]>(
      "SELECT k.id FROM krs k WHERE k.mahasiswa_id = ? AND k.tahun_akademik_id = ? AND k.status IN ('draf','diajukan','ditolak')",
      [mahasiswaId, ta?.id ?? 0],
    );
    for (const k of krs) {
      const [kelas] = await conn.query<RowDataPacket[]>("SELECT kelas_id FROM krs_detail WHERE krs_id = ?", [k.id]);
      await conn.execute("DELETE FROM krs WHERE id = ?", [k.id]);
      await hitungUlangTerisi(conn, kelas.map((x) => Number(x.kelas_id)));
    }
    // Usulan tambah/batal yang masih menunggu ikut dibatalkan; KRS yang sudah disetujui tidak disentuh.
    const [usulan] = await conn.query<RowDataPacket[]>(
      `SELECT p.id, pd.kelas_id FROM krs_perubahan p JOIN krs k ON k.id = p.krs_id
         JOIN krs_perubahan_detail pd ON pd.perubahan_id = p.id
        WHERE k.mahasiswa_id = ? AND k.tahun_akademik_id = ? AND p.status = 'diajukan'`,
      [mahasiswaId, ta?.id ?? 0],
    );
    if (usulan.length) {
      await conn.query("UPDATE krs_perubahan SET status = 'ditarik' WHERE id IN (?)", [usulan.map((u) => u.id)]);
      await hitungUlangTerisi(conn, usulan.map((u) => Number(u.kelas_id)));
    }
  }
  await kirimNotifikasi(conn, {
    userId: m.user_id,
    judul: "Status Akademik Berubah",
    pesan: `Status Anda menjadi ${baru} efektif ${efektif}.${alasan ? ` ${alasan}` : ""}`,
    tautan: "/biodata",
  });
  await catatAudit(oleh, "status_mahasiswa", `${m.nama}: ${m.status_akademik} → ${baru} (${efektif})`, conn, {
    lama: { status: m.status_akademik },
    baru: { status: baru, efektif, alasan },
  });
  return m.nama as string;
}

export async function ubahStatusMahasiswa(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("master", "U");
  return jalankan(async () => {
    const id = idDari(formData, "mahasiswa_id");
    const baru = teks(formData, "status") as (typeof STATUS)[number];
    if (!STATUS.includes(baru)) throw new GagalAksi("Status tidak valid.");
    const efektif = tanggal(formData, "tanggal_efektif");
    if (!efektif) throw new GagalAksi("Tanggal efektif wajib diisi.");
    const alasan = teks(formData, "alasan", 255);
    if (alasan.length < 5) throw new GagalAksi("Tulis alasan/dasar perubahan status.");
    return withTransaction(async (conn) => `Status ${await terapkanStatus(conn, id, baru, efektif, alasan, user.userId)} diperbarui.`);
  });
}

/** Mahasiswa mengajukan cuti akademik untuk semester aktif. */
export async function ajukanCuti(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("krs", "C");
  return jalankan(async () => {
    if (!user.mahasiswaId) throw new GagalAksi("Hanya mahasiswa.");
    const alasan = teks(formData, "alasan", 2000);
    if (alasan.length < 20) throw new GagalAksi("Jelaskan alasan cuti (minimal 20 karakter).");
    const ta = await getTahunAktif();
    if (!ta) throw new GagalAksi("Belum ada semester aktif.");
    return withTransaction(async (conn) => {
      const [[m]] = await conn.query<RowDataPacket[]>("SELECT status_akademik FROM mahasiswa WHERE id = ? FOR UPDATE", [user.mahasiswaId]);
      if (m.status_akademik !== "aktif") throw new GagalAksi("Cuti hanya dapat diajukan mahasiswa berstatus aktif.");
      const [[ada]] = await conn.query<RowDataPacket[]>(
        "SELECT id FROM pengajuan_cuti WHERE mahasiswa_id = ? AND tahun_akademik_id = ? AND status <> 'ditolak'",
        [user.mahasiswaId, ta.id],
      );
      if (ada) throw new GagalAksi("Anda sudah mengajukan cuti untuk semester ini.");
      await conn.execute("INSERT INTO pengajuan_cuti (mahasiswa_id, tahun_akademik_id, alasan) VALUES (?, ?, ?)", [user.mahasiswaId, ta.id, alasan]);
      await catatAudit(user.userId, "cuti_ajukan", `TA ${ta.kode}`, conn);
      return "Pengajuan cuti terkirim ke BAAK.";
    });
  });
}

/** BAAK menyetujui (status → cuti) atau menolak pengajuan cuti. */
export async function prosesCuti(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("master", "U");
  return jalankan(async () => {
    const id = idDari(formData);
    const setuju = formData.get("keputusan") === "setuju";
    const catatan = teks(formData, "catatan", 255);
    if (!setuju && catatan.length < 5) throw new GagalAksi("Tulis alasan penolakan.");
    return withTransaction(async (conn) => {
      const [[c]] = await conn.query<RowDataPacket[]>(
        "SELECT c.*, m.user_id FROM pengajuan_cuti c JOIN mahasiswa m ON m.id = c.mahasiswa_id WHERE c.id = ? FOR UPDATE",
        [id],
      );
      if (!c || c.status !== "diajukan") throw new GagalAksi("Pengajuan tidak ditemukan atau sudah diproses.");
      await conn.execute("UPDATE pengajuan_cuti SET status = ?, catatan = ?, diproses_oleh = ?, diproses_at = NOW() WHERE id = ?", [
        setuju ? "disetujui" : "ditolak",
        catatan || null,
        user.userId,
        id,
      ]);
      if (setuju) {
        const hariIni = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
        await terapkanStatus(conn, c.mahasiswa_id, "cuti", hariIni, `Cuti akademik disetujui${catatan ? `: ${catatan}` : ""}`, user.userId);
      } else {
        await kirimNotifikasi(conn, { userId: c.user_id, judul: "Pengajuan Cuti Ditolak", pesan: `Alasan: ${catatan}`, tipe: "peringatan", tautan: "/akademik/cuti" });
        await catatAudit(user.userId, "cuti_tolak", `#${id} · ${catatan}`, conn);
      }
      return setuju ? "Cuti disetujui; status mahasiswa menjadi cuti." : "Pengajuan cuti ditolak.";
    });
  });
}

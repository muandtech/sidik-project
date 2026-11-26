"use server";

import { randomInt } from "node:crypto";
import { GagalAksi, idDari, jalankan, teks, type AksiState } from "@/lib/aksi";
import { aksesKelas, wajibDosen } from "@/lib/akses";
import { catatAudit } from "@/lib/audit";
import { queryOne, withTransaction } from "@/lib/db";
import { requireUser } from "@/lib/session";

async function pertemuanDosen(userId: Parameters<typeof wajibDosen>[0], pertemuanId: number) {
  const p = await queryOne<{ course_id: number; ke: number }>("SELECT course_id, ke FROM pertemuan WHERE id = ?", [pertemuanId]);
  if (!p) throw new GagalAksi("Pertemuan tidak ditemukan.");
  await wajibDosen(userId, p.course_id);
  return p;
}

/** FR-EL-09: dosen membuka kode presensi (juga dipakai QR) dengan batas waktu. */
export async function bukaKodePresensi(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser();
  return jalankan(async () => {
    const id = idDari(formData, "pertemuan_id");
    await pertemuanDosen(user, id);
    const menit = Number((await queryOne<{ nilai: string }>("SELECT nilai FROM pengaturan WHERE kunci = 'presensi_kode_menit'"))?.nilai ?? 15);
    const kode = String(randomInt(100000, 999999));
    await withTransaction(async (conn) => {
      await conn.execute(
        "INSERT INTO presensi_sesi (pertemuan_id, kode, berlaku_sampai, dibuat_oleh) VALUES (?, ?, NOW() + INTERVAL ? MINUTE, ?) ON DUPLICATE KEY UPDATE kode = VALUES(kode), berlaku_sampai = VALUES(berlaku_sampai)",
        [id, kode, menit, user.id],
      );
    });
    return `Kode presensi ${kode} berlaku ${menit} menit.`;
  });
}

/** FR-EL-09: presensi manual oleh dosen untuk seluruh peserta satu pertemuan. */
export async function simpanPresensiManual(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser();
  return jalankan(async () => {
    const id = idDari(formData, "pertemuan_id");
    const p = await pertemuanDosen(user, id);
    return withTransaction(async (conn) => {
      let n = 0;
      for (const [k, v] of formData.entries()) {
        const m = /^status_(\d+)$/.exec(k);
        if (!m || !["hadir", "izin", "sakit", "alpa"].includes(String(v))) continue;
        await conn.execute(
          `INSERT INTO presensi (pertemuan_id, sidik_user_id, status, metode) SELECT ?, sidik_user_id, ?, 'manual' FROM enrollment
            WHERE course_id = ? AND sidik_user_id = ? AND status = 'aktif'
           ON DUPLICATE KEY UPDATE status = VALUES(status), metode = 'manual', waktu = NOW()`,
          [id, v, p.course_id, Number(m[1])],
        );
        n++;
      }
      await catatAudit(user.id, "presensi_manual", `pertemuan ${p.ke} kelas #${p.course_id}: ${n} peserta`, conn);
      return `Presensi pertemuan ${p.ke} disimpan (${n} peserta).`;
    });
  });
}

/** Mahasiswa presensi mandiri memasukkan kode yang masih berlaku. */
export async function presensiKode(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser();
  return jalankan(async () => {
    const courseId = idDari(formData, "course_id");
    const { peran } = await aksesKelas(user, courseId);
    if (peran !== "mahasiswa") throw new GagalAksi("Hanya peserta kelas yang dapat presensi.");
    const kode = teks(formData, "kode", 10);
    const s = await queryOne<{ pertemuan_id: number; ke: number }>(
      `SELECT ps.pertemuan_id, p.ke FROM presensi_sesi ps JOIN pertemuan p ON p.id = ps.pertemuan_id
        WHERE p.course_id = ? AND ps.kode = ? AND ps.berlaku_sampai > NOW()`,
      [courseId, kode],
    );
    if (!s) throw new GagalAksi("Kode presensi salah atau sudah kedaluwarsa.");
    return withTransaction(async (conn) => {
      await conn.execute(
        "INSERT INTO presensi (pertemuan_id, sidik_user_id, status, metode) VALUES (?, ?, 'hadir', 'kode') ON DUPLICATE KEY UPDATE status = 'hadir', metode = 'kode', waktu = NOW()",
        [s.pertemuan_id, user.sidikUserId],
      );
      return `Presensi pertemuan ${s.ke} tercatat: hadir.`;
    });
  });
}

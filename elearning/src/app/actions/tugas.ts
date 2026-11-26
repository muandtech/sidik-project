"use server";

import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { GagalAksi, idDari, jalankan, teks, wajib, type AksiState } from "@/lib/aksi";
import { aksesKelas, wajibDosen } from "@/lib/akses";
import { catatAudit } from "@/lib/audit";
import { simpanBerkas } from "@/lib/berkas";
import { queryOne, withTransaction } from "@/lib/db";
import { kabari, kabariPeserta } from "@/lib/notifikasi";
import { requireUser } from "@/lib/session";

/** FR-EL-04: tugas dengan deskripsi, lampiran, tenggat, bobot, tipe & ukuran berkas. */
export async function simpanTugas(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser();
  return jalankan(async () => {
    const courseId = idDari(formData, "course_id");
    const id = Number(formData.get("id")) || null;
    const { course } = await wajibDosen(user, courseId);
    if (course.status !== "aktif") throw new GagalAksi("Kelas arsip tidak dapat diubah.");
    const judul = wajib(formData, "judul", "Judul", 160);
    const deskripsi = wajib(formData, "deskripsi", "Deskripsi", 20000);
    const tenggat = teks(formData, "tenggat", 16).replace("T", " ");
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(tenggat)) throw new GagalAksi("Isi tenggat.");
    const tipe = teks(formData, "tipe_berkas", 120).toLowerCase().replace(/\s/g, "") || "pdf,doc,docx";
    if (!/^[a-z0-9]{1,6}(,[a-z0-9]{1,6})*$/.test(tipe)) throw new GagalAksi("Tipe berkas berupa daftar ekstensi, mis. pdf,docx,zip");
    const maks = Number(formData.get("maks_mb"));
    if (!(maks >= 1 && maks <= 100)) throw new GagalAksi("Ukuran maksimal 1–100 MB.");
    const bobot = Number(formData.get("bobot")) || 1;
    const terlambat = formData.get("terima_terlambat") === "1" ? 1 : 0;
    const pertemuan = Number(formData.get("pertemuan_id")) || null;
    const f = formData.get("lampiran");
    const lampiran = f instanceof File && f.size > 0 ? await simpanBerkas(f, { ekstensi: ["pdf", "doc", "docx", "ppt", "pptx", "xls", "xlsx", "zip", "jpg", "png"], maksMb: 20 }) : null;
    if (typeof lampiran === "string") throw new GagalAksi(lampiran);
    return withTransaction(async (conn) => {
      const nilai = [pertemuan, judul, deskripsi, tenggat, terlambat, tipe, maks, bobot];
      if (id) {
        await conn.execute(
          `UPDATE tugas SET pertemuan_id = ?, judul = ?, deskripsi = ?, tenggat = ?, terima_terlambat = ?, tipe_berkas = ?, maks_mb = ?, bobot = ?
             ${lampiran ? ", lampiran = ?, lampiran_nama = ?" : ""} WHERE id = ? AND course_id = ?`,
          [...nilai, ...(lampiran ? [lampiran.berkas, lampiran.nama] : []), id, courseId],
        );
        await catatAudit(user.id, "tugas_ubah", `tugas #${id}`, conn, { judul, tenggat, bobot });
        return "Tugas diperbarui.";
      }
      const [h] = await conn.execute<ResultSetHeader>(
        `INSERT INTO tugas (pertemuan_id, judul, deskripsi, tenggat, terima_terlambat, tipe_berkas, maks_mb, bobot, course_id, lampiran, lampiran_nama, dibuat_oleh)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [...nilai, courseId, lampiran?.berkas ?? null, lampiran?.nama ?? null, user.id],
      );
      await kabariPeserta(conn, courseId, "Tugas baru", `${judul} · tenggat ${tenggat}`, `/kelas/${courseId}/tugas/${h.insertId}`);
      return "Tugas dibuat dan peserta diberi notifikasi.";
    });
  });
}

/** FR-EL-05: pengumpulan; lewat tenggat ditandai terlambat atau ditolak sesuai pengaturan. Versi tercatat. */
export async function kumpulkanTugas(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser();
  return jalankan(async () => {
    const tugasId = idDari(formData, "tugas_id");
    const t = await queryOne<{ course_id: number; tenggat: string; terima_terlambat: number; tipe_berkas: string; maks_mb: number; lewat: number }>(
      "SELECT course_id, tenggat, terima_terlambat, tipe_berkas, maks_mb, tenggat < NOW() AS lewat FROM tugas WHERE id = ?",
      [tugasId],
    );
    if (!t) throw new GagalAksi("Tugas tidak ditemukan.");
    const { peran, course } = await aksesKelas(user, t.course_id);
    if (peran !== "mahasiswa") throw new GagalAksi("Hanya peserta kelas yang dapat mengumpulkan.");
    if (course.nilai_terkunci) throw new GagalAksi("Nilai kelas sudah dipublikasikan; pengumpulan ditutup.");
    if (t.lewat && !t.terima_terlambat) throw new GagalAksi("Tenggat sudah lewat dan tugas ini tidak menerima pengumpulan terlambat.");
    const isiTeks = teks(formData, "teks", 20000);
    const f = formData.get("berkas");
    const berkas = f instanceof File && f.size > 0 ? await simpanBerkas(f, { ekstensi: t.tipe_berkas.split(","), maksMb: t.maks_mb }) : null;
    if (typeof berkas === "string") throw new GagalAksi(berkas);
    if (!berkas && !isiTeks) throw new GagalAksi("Unggah berkas atau tulis jawaban.");
    return withTransaction(async (conn) => {
      const [[lama]] = await conn.query<RowDataPacket[]>("SELECT nilai FROM submission WHERE tugas_id = ? AND sidik_user_id = ? FOR UPDATE", [tugasId, user.sidikUserId]);
      if (lama?.nilai !== null && lama?.nilai !== undefined) throw new GagalAksi("Tugas sudah dinilai; pengumpulan tidak dapat diubah.");
      await conn.execute(
        `INSERT INTO submission (tugas_id, sidik_user_id, berkas, berkas_nama, berkas_tipe, teks, submitted_at, terlambat)
         VALUES (?, ?, ?, ?, ?, ?, NOW(), ?)
         ON DUPLICATE KEY UPDATE berkas = COALESCE(VALUES(berkas), berkas), berkas_nama = COALESCE(VALUES(berkas_nama), berkas_nama),
           berkas_tipe = COALESCE(VALUES(berkas_tipe), berkas_tipe), teks = VALUES(teks), versi = versi + 1, submitted_at = NOW(), terlambat = VALUES(terlambat)`,
        [tugasId, user.sidikUserId, berkas?.berkas ?? null, berkas?.nama ?? null, berkas?.tipe ?? null, isiTeks || null, t.lewat ? 1 : 0],
      );
      return t.lewat ? "Tugas dikumpulkan (ditandai terlambat)." : "Tugas berhasil dikumpulkan.";
    });
  });
}

/** FR-EL-06: nilai & feedback; perubahan nilai tercatat di audit (FR-EL-24). */
export async function nilaiTugas(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser();
  return jalankan(async () => {
    const id = idDari(formData);
    const s = await queryOne<{ course_id: number; sidik_user_id: number; nilai: string | null; judul: string; tugas_id: number }>(
      "SELECT t.course_id, s.sidik_user_id, s.nilai, t.judul, t.id AS tugas_id FROM submission s JOIN tugas t ON t.id = s.tugas_id WHERE s.id = ?",
      [id],
    );
    if (!s) throw new GagalAksi("Pengumpulan tidak ditemukan.");
    const { course } = await wajibDosen(user, s.course_id);
    if (course.nilai_terkunci) throw new GagalAksi("Nilai kelas sudah dipublikasikan SIDIK dan terkunci.");
    const nilai = Number(String(formData.get("nilai") ?? "").replace(",", "."));
    if (!(nilai >= 0 && nilai <= 100)) throw new GagalAksi("Nilai 0–100.");
    return withTransaction(async (conn) => {
      await conn.execute("UPDATE submission SET nilai = ?, feedback = ?, dinilai_oleh = ?, dinilai_at = NOW() WHERE id = ?", [nilai, teks(formData, "feedback", 5000) || null, user.id, id]);
      await catatAudit(user.id, "nilai_tugas", `submission #${id}`, conn, { lama: s.nilai, baru: nilai });
      await kabari(conn, s.sidik_user_id, "Nilai tugas terbit", `${s.judul}: ${nilai}`, `/kelas/${s.course_id}/tugas/${s.tugas_id}`);
      return "Nilai disimpan.";
    });
  });
}

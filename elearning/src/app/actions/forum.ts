"use server";

import type { ResultSetHeader } from "mysql2/promise";
import { GagalAksi, idDari, jalankan, wajib, type AksiState } from "@/lib/aksi";
import { aksesKelas, wajibDosen } from "@/lib/akses";
import { db, queryOne } from "@/lib/db";
import { kabari } from "@/lib/notifikasi";
import { requireUser } from "@/lib/session";

/** FR-EL-10: topik diskusi per kelas atau per pertemuan. */
export async function buatTopik(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser();
  return jalankan(async () => {
    const courseId = idDari(formData, "course_id");
    const { peran } = await aksesKelas(user, courseId);
    if (peran === "pemantau") throw new GagalAksi("Mode pantau tidak dapat membuat topik.");
    const [h] = await db.execute<ResultSetHeader>("INSERT INTO forum_topik (course_id, pertemuan_id, judul, isi, penulis_id) VALUES (?, ?, ?, ?, ?)", [
      courseId,
      Number(formData.get("pertemuan_id")) || null,
      wajib(formData, "judul", "Judul", 160),
      wajib(formData, "isi", "Isi", 10000),
      user.id,
    ]);
    return `Topik dibuat (#${h.insertId}).`;
  });
}

/** Balasan berjenjang; penulis topik/balasan induk diberi notifikasi. */
export async function balasTopik(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser();
  return jalankan(async () => {
    const topikId = idDari(formData, "topik_id");
    const t = await queryOne<{ course_id: number; ditutup: number; judul: string; penulis: number }>(
      "SELECT t.course_id, t.ditutup, t.judul, u.sidik_user_id AS penulis FROM forum_topik t JOIN users u ON u.id = t.penulis_id WHERE t.id = ?",
      [topikId],
    );
    if (!t) throw new GagalAksi("Topik tidak ditemukan.");
    const { peran } = await aksesKelas(user, t.course_id);
    if (peran === "pemantau") throw new GagalAksi("Mode pantau tidak dapat membalas.");
    if (t.ditutup && peran !== "dosen") throw new GagalAksi("Topik sudah ditutup dosen.");
    const parent = Number(formData.get("parent_id")) || null;
    const isi = wajib(formData, "isi", "Balasan", 10000);
    await db.execute("INSERT INTO forum_post (topik_id, parent_id, isi, penulis_id) VALUES (?, ?, ?, ?)", [topikId, parent, isi, user.id]);
    const tujuan = parent
      ? (await queryOne<{ s: number }>("SELECT u.sidik_user_id AS s FROM forum_post p JOIN users u ON u.id = p.penulis_id WHERE p.id = ?", [parent]))?.s
      : t.penulis;
    if (tujuan && tujuan !== user.sidikUserId) await kabari(null, tujuan, "Balasan forum", `${user.nama} membalas di "${t.judul}"`, `/kelas/${t.course_id}/forum/${topikId}`);
    return "Balasan terkirim.";
  });
}

/** Moderasi dosen: sematkan/tutup topik, hapus balasan. */
export async function moderasiForum(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser();
  return jalankan(async () => {
    const aksi = String(formData.get("aksi"));
    const id = idDari(formData);
    const courseId = aksi === "hapus"
      ? (await queryOne<{ c: number }>("SELECT t.course_id AS c FROM forum_post p JOIN forum_topik t ON t.id = p.topik_id WHERE p.id = ?", [id]))?.c
      : (await queryOne<{ c: number }>("SELECT course_id AS c FROM forum_topik WHERE id = ?", [id]))?.c;
    if (!courseId) throw new GagalAksi("Data tidak ditemukan.");
    await wajibDosen(user, courseId);
    if (aksi === "sematkan") await db.execute("UPDATE forum_topik SET disematkan = 1 - disematkan WHERE id = ?", [id]);
    else if (aksi === "tutup") await db.execute("UPDATE forum_topik SET ditutup = 1 - ditutup WHERE id = ?", [id]);
    else if (aksi === "hapus") await db.execute("UPDATE forum_post SET dihapus = 1 WHERE id = ?", [id]);
    return "Diperbarui.";
  });
}

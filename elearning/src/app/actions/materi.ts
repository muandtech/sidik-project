"use server";

import type { ResultSetHeader } from "mysql2/promise";
import { GagalAksi, idDari, jalankan, teks, wajib, type AksiState } from "@/lib/aksi";
import { wajibDosen } from "@/lib/akses";
import { catatAudit } from "@/lib/audit";
import { simpanBerkas } from "@/lib/berkas";
import { db, queryOne, withTransaction } from "@/lib/db";
import { kabariPeserta } from "@/lib/notifikasi";
import { requireUser } from "@/lib/session";

async function pengaturan(kunci: string, cadangan: string) {
  return (await queryOne<{ nilai: string }>("SELECT nilai FROM pengaturan WHERE kunci = ?", [kunci]))?.nilai ?? cadangan;
}

/** Topik, tanggal, dan tautan kelas virtual per pertemuan (FR-EL-17). */
export async function ubahPertemuan(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser();
  return jalankan(async () => {
    const id = idDari(formData);
    const p = await queryOne<{ course_id: number }>("SELECT course_id FROM pertemuan WHERE id = ?", [id]);
    if (!p) throw new GagalAksi("Pertemuan tidak ditemukan.");
    await wajibDosen(user, p.course_id);
    const link = teks(formData, "link_virtual", 255);
    if (link && !/^https:\/\//.test(link)) throw new GagalAksi("Tautan kelas virtual harus diawali https://");
    const tgl = teks(formData, "tanggal", 10);
    await db.execute("UPDATE pertemuan SET topik = ?, tanggal = ?, link_virtual = ? WHERE id = ?", [teks(formData, "topik", 160) || null, tgl || null, link || null, id]);
    return "Pertemuan diperbarui.";
  });
}

/** FR-EL-03: materi berkas (PDF/PPT/DOC/…), tautan video, atau teks per pertemuan; peserta diberi notifikasi. */
export async function tambahMateri(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser();
  return jalankan(async () => {
    const pertemuanId = idDari(formData, "pertemuan_id");
    const p = await queryOne<{ course_id: number; ke: number }>("SELECT course_id, ke FROM pertemuan WHERE id = ?", [pertemuanId]);
    if (!p) throw new GagalAksi("Pertemuan tidak ditemukan.");
    await wajibDosen(user, p.course_id);
    const judul = wajib(formData, "judul", "Judul materi", 160);
    const tipe = teks(formData, "tipe");
    let isi: string | null = null;
    let berkas: Awaited<ReturnType<typeof simpanBerkas>> | null = null;
    if (tipe === "tautan") {
      isi = wajib(formData, "isi", "Tautan", 1000);
      if (!/^https?:\/\//.test(isi)) throw new GagalAksi("Tautan harus diawali http(s)://");
    } else if (tipe === "teks") {
      isi = wajib(formData, "isi", "Isi materi", 20000);
    } else if (tipe === "berkas") {
      const f = formData.get("berkas");
      if (!(f instanceof File) || f.size === 0) throw new GagalAksi("Pilih berkas materi.");
      berkas = await simpanBerkas(f, {
        ekstensi: (await pengaturan("tipe_berkas_materi", "pdf,ppt,pptx,doc,docx")).split(","),
        maksMb: Number(await pengaturan("maks_unggah_mb", "20")),
      });
      if (typeof berkas === "string") throw new GagalAksi(berkas);
    } else throw new GagalAksi("Pilih tipe materi.");
    const publish = teks(formData, "publish_at", 16).replace("T", " ") || null;
    return withTransaction(async (conn) => {
      const b = berkas && typeof berkas !== "string" ? berkas : null;
      const [h] = await conn.execute<ResultSetHeader>(
        `INSERT INTO materi (pertemuan_id, judul, tipe, isi, berkas, berkas_nama, berkas_tipe, ukuran_kb, publish_at, dibuat_oleh)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, NOW()), ?)`,
        [pertemuanId, judul, tipe, isi, b?.berkas ?? null, b?.nama ?? null, b?.tipe ?? null, b?.ukuranKb ?? null, publish, user.id],
      );
      if (!publish) await kabariPeserta(conn, p.course_id, "Materi baru", `${judul} (pertemuan ${p.ke})`, `/kelas/${p.course_id}#p${p.ke}`);
      await catatAudit(user.id, "materi_tambah", `materi #${h.insertId} kelas #${p.course_id}`, conn);
      return "Materi ditambahkan.";
    });
  });
}

export async function hapusMateri(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser();
  return jalankan(async () => {
    const id = idDari(formData);
    const m = await queryOne<{ course_id: number }>("SELECT p.course_id FROM materi m JOIN pertemuan p ON p.id = m.pertemuan_id WHERE m.id = ?", [id]);
    if (!m) throw new GagalAksi("Materi tidak ditemukan.");
    await wajibDosen(user, m.course_id);
    await db.execute("DELETE FROM materi WHERE id = ?", [id]);
    await catatAudit(user.id, "materi_hapus", `materi #${id}`);
    return "Materi dihapus.";
  });
}

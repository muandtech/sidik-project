"use server";

import { createHash } from "node:crypto";
import { GagalAksi, idDari, jalankan, type AksiState } from "@/lib/aksi";
import { wajibDosen } from "@/lib/akses";
import { catatAudit } from "@/lib/audit";
import { db, withTransaction } from "@/lib/db";
import { KOMPONEN, rekapKelas } from "@/lib/nilai";
import { kabariPeserta } from "@/lib/notifikasi";
import { requireUser } from "@/lib/session";
import { apiSidik } from "@/lib/sidik";
import { catatSync, syncStatusNilai } from "@/lib/sync";

/** BR-EL-04: total bobot komponen harus 100%. */
export async function simpanBobot(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser();
  return jalankan(async () => {
    const courseId = idDari(formData, "course_id");
    const { course } = await wajibDosen(user, courseId);
    if (course.nilai_terkunci) throw new GagalAksi("Nilai kelas sudah terkunci.");
    const bobot = KOMPONEN.map((k) => [k, Math.max(0, Math.min(100, Math.round(Number(formData.get(k)) || 0)))] as const);
    const total = bobot.reduce((n, [, b]) => n + b, 0);
    if (total !== 100) throw new GagalAksi(`Total bobot harus 100% (sekarang ${total}%).`);
    await withTransaction(async (conn) => {
      for (const [k, b] of bobot) await conn.execute("INSERT INTO komponen_nilai (course_id, komponen, bobot) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE bobot = VALUES(bobot)", [courseId, k, b]);
      await catatAudit(user.id, "nilai_bobot", `kelas #${courseId}`, conn, Object.fromEntries(bobot));
    });
    return "Bobot komponen disimpan.";
  });
}

/** Nilai komponen manual (mis. UTS/UAS luring) menggantikan hasil otomatis; kosongkan untuk kembali ke otomatis. */
export async function simpanNilaiManual(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser();
  return jalankan(async () => {
    const courseId = idDari(formData, "course_id");
    const { course } = await wajibDosen(user, courseId);
    if (course.nilai_terkunci) throw new GagalAksi("Nilai kelas sudah dipublikasikan SIDIK dan terkunci (FR-EL-20).");
    const komponen = String(formData.get("komponen"));
    if (!(KOMPONEN as readonly string[]).includes(komponen)) throw new GagalAksi("Komponen tidak valid.");
    return withTransaction(async (conn) => {
      let n = 0;
      for (const [k, v] of formData.entries()) {
        const m = /^n_(\d+)$/.exec(k);
        if (!m) continue;
        const teks = String(v).trim().replace(",", ".");
        if (teks === "") {
          await conn.execute("DELETE FROM nilai_manual WHERE course_id = ? AND sidik_user_id = ? AND komponen = ?", [courseId, m[1], komponen]);
          continue;
        }
        const nilai = Number(teks);
        if (!(nilai >= 0 && nilai <= 100)) throw new GagalAksi("Nilai 0–100.");
        await conn.execute(
          "INSERT INTO nilai_manual (course_id, sidik_user_id, komponen, nilai) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE nilai = VALUES(nilai)",
          [courseId, m[1], komponen, nilai],
        );
        n++;
      }
      await catatAudit(user.id, "nilai_manual", `kelas #${courseId} ${komponen}: ${n} nilai`, conn);
      return `Nilai ${komponen.toUpperCase()} disimpan (${n}).`;
    });
  });
}

/**
 * FR-EL-12 / UC-EL-09: kirim nilai akhir peserta aktif ke SIDIK dalam satu batch dengan idempotency key.
 * Dapat dikirim ulang selama belum divalidasi; SIDIK menolak seluruh batch bila ada peserta tidak cocok.
 */
export async function kirimNilai(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser();
  return jalankan(async () => {
    const courseId = idDari(formData, "course_id");
    const { course } = await wajibDosen(user, courseId);
    if (course.nilai_terkunci) throw new GagalAksi("Nilai sudah dipublikasikan SIDIK; tidak dapat dikirim ulang (BR-EL-05).");
    const { baris, bobot } = await rekapKelas(courseId);
    const total = KOMPONEN.reduce((n, k) => n + bobot[k], 0);
    if (total !== 100) throw new GagalAksi(`Total bobot komponen ${total}%; harus 100% sebelum dikirim (BR-EL-04).`);
    const nilai = baris.filter((b) => b.status === "aktif").map((b) => ({ nim: b.nim, nilai_angka: b.akhir }));
    if (nilai.length === 0) throw new GagalAksi("Belum ada peserta aktif.");
    const body = JSON.stringify({ kelas_id: course.sidik_kelas_id, nilai });
    // Isi yang sama → key yang sama, sehingga klik ganda/kirim ulang tidak membuat batch ganda di SIDIK.
    const key = `el-${courseId}-${createHash("sha256").update(body).digest("hex").slice(0, 32)}`;
    const { status, data } = await apiSidik<{ status: string; diterima: number; errors: { nim: string; alasan: string }[]; message?: string }>("/nilai", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": key },
      body,
    });
    const diterima = status === 200 && data.status === "diterima";
    await db.execute(
      "INSERT INTO grade_submission (course_id, idempotency_key, status, jumlah, respons, dikirim_oleh) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE respons = VALUES(respons)",
      [courseId, key, diterima ? "diterima" : "ditolak", nilai.length, JSON.stringify(data), user.id],
    );
    await catatSync("nilai", course.kode_kelas, diterima ? "sukses" : "gagal", diterima ? `${data.diterima} nilai diterima` : JSON.stringify(data.errors ?? data.message));
    await catatAudit(user.id, "nilai_kirim", `kelas #${courseId}: ${diterima ? "diterima" : "ditolak"}`, undefined, { key, nilai });
    if (!diterima) {
      const rinci = (data.errors ?? []).map((e) => `${e.nim}: ${e.alasan}`).join("; ");
      throw new GagalAksi(`SIDIK menolak batch nilai. ${rinci || data.message || `HTTP ${status}`}`);
    }
    await syncStatusNilai(courseId).catch(() => {});
    return `${data.diterima} nilai diterima SIDIK dan menunggu validasi Kaprodi/BAAK.`;
  });
}

export async function perbaruiStatusNilai(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser();
  return jalankan(async () => {
    const courseId = idDari(formData, "course_id");
    await wajibDosen(user, courseId);
    const s = await syncStatusNilai(courseId);
    if (s.every((x) => x.status === "dipublikasi") && s.length) await kabariPeserta(null, courseId, "Nilai akhir terbit", "Nilai akhir kelas telah dipublikasikan di SIDIK (KHS).", `/kelas/${courseId}/nilai`);
    return "Status nilai dari SIDIK diperbarui.";
  });
}

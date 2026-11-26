"use server";

import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { redirect } from "next/navigation";
import { GagalAksi, idDari, jalankan, teks, wajib, type AksiState } from "@/lib/aksi";
import { aksesKelas, wajibDosen } from "@/lib/akses";
import { catatAudit } from "@/lib/audit";
import { db, query, queryOne, withTransaction } from "@/lib/db";
import { hitungSkor, selesaikanAttempt } from "@/lib/kuis";
import { kabariPeserta } from "@/lib/notifikasi";
import { requireUser } from "@/lib/session";

/** Dosen hanya mengelola bank soal mata kuliah yang (pernah) diampunya. */
async function wajibPengampuMk(sidikUserId: number, kodeMk: string) {
  const ok = await queryOne("SELECT 1 FROM course_teacher ct JOIN courses c ON c.id = ct.course_id WHERE ct.sidik_user_id = ? AND c.kode_mk = ?", [sidikUserId, kodeMk]);
  if (!ok) throw new GagalAksi("Anda bukan pengampu mata kuliah ini.");
}

/** FR-EL-18: soal PG, benar/salah, isian singkat, esai. */
export async function simpanSoal(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser("dosen", "kaprodi");
  return jalankan(async () => {
    const id = Number(formData.get("id")) || null;
    const kodeMk = wajib(formData, "kode_mk", "Mata kuliah", 15);
    await wajibPengampuMk(user.sidikUserId, kodeMk);
    const tipe = teks(formData, "tipe");
    if (!["pg", "bs", "isian", "esai"].includes(tipe)) throw new GagalAksi("Tipe soal tidak valid.");
    const soal = wajib(formData, "teks", "Teks soal", 10000);
    const skor = Number(formData.get("skor")) || 1;
    let opsi: string | null = null;
    let kunci: string | null = teks(formData, "kunci", 255) || null;
    if (tipe === "pg") {
      const daftar = formData.getAll("opsi").map((o) => String(o).trim()).filter(Boolean);
      if (daftar.length < 2) throw new GagalAksi("Soal pilihan ganda minimal 2 opsi.");
      const k = Number(kunci);
      if (!(Number.isInteger(k) && k >= 0 && k < daftar.length)) throw new GagalAksi("Pilih kunci jawaban.");
      opsi = JSON.stringify(daftar);
    } else if (tipe === "bs") {
      if (kunci !== "benar" && kunci !== "salah") throw new GagalAksi("Kunci benar/salah wajib dipilih.");
    } else if (tipe === "isian") {
      if (!kunci) throw new GagalAksi("Isi kunci jawaban (pisahkan beberapa jawaban benar dengan |).");
    } else kunci = null;
    if (id) {
      const lama = await queryOne<{ kode_mk: string }>("SELECT kode_mk FROM bank_soal WHERE id = ?", [id]);
      if (lama?.kode_mk !== kodeMk) throw new GagalAksi("Soal tidak ditemukan.");
      await db.execute("UPDATE bank_soal SET tipe = ?, teks = ?, opsi = ?, kunci = ?, skor = ? WHERE id = ?", [tipe, soal, opsi, kunci, skor, id]);
      await catatAudit(user.id, "soal_ubah", `soal #${id}`);
      return "Soal diperbarui.";
    }
    await db.execute("INSERT INTO bank_soal (kode_mk, tipe, teks, opsi, kunci, skor, dibuat_oleh) VALUES (?, ?, ?, ?, ?, ?, ?)", [kodeMk, tipe, soal, opsi, kunci, skor, user.id]);
    return "Soal ditambahkan ke bank soal.";
  });
}

export async function hapusSoal(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser("dosen", "kaprodi");
  return jalankan(async () => {
    const id = idDari(formData);
    const s = await queryOne<{ kode_mk: string; dipakai: number }>("SELECT kode_mk, (SELECT COUNT(*) FROM kuis_soal WHERE soal_id = bank_soal.id) AS dipakai FROM bank_soal WHERE id = ?", [id]);
    if (!s) throw new GagalAksi("Soal tidak ditemukan.");
    await wajibPengampuMk(user.sidikUserId, s.kode_mk);
    if (Number(s.dipakai)) throw new GagalAksi("Soal sudah dipakai di kuis sehingga tidak dapat dihapus.");
    await db.execute("DELETE FROM bank_soal WHERE id = ?", [id]);
    return "Soal dihapus.";
  });
}

/** FR-EL-07: pengaturan kuis/ujian (jadwal buka-tutup, durasi, acak, jumlah percobaan). Tercatat di audit (FR-EL-24). */
export async function simpanKuis(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser();
  return jalankan(async () => {
    const courseId = idDari(formData, "course_id");
    const id = Number(formData.get("id")) || null;
    const { course } = await wajibDosen(user, courseId);
    if (course.nilai_terkunci) throw new GagalAksi("Nilai kelas sudah terkunci.");
    const judul = wajib(formData, "judul", "Judul", 160);
    const jenis = ["kuis", "uts", "uas"].includes(teks(formData, "jenis")) ? teks(formData, "jenis") : "kuis";
    const buka = teks(formData, "buka_at", 16).replace("T", " ");
    const tutup = teks(formData, "tutup_at", 16).replace("T", " ");
    if (!buka || !tutup || buka >= tutup) throw new GagalAksi("Jadwal buka harus sebelum jadwal tutup.");
    const durasi = Number(formData.get("durasi_menit"));
    if (!(durasi >= 1 && durasi <= 600)) throw new GagalAksi("Durasi 1–600 menit.");
    const percobaan = Math.max(1, Math.min(10, Number(formData.get("maks_percobaan")) || 1));
    const data = [judul, jenis, buka, tutup, durasi, formData.get("acak") === "1" ? 1 : 0, percobaan, formData.get("syarat_presensi") === "1" ? 1 : 0];
    if (id) {
      await db.execute("UPDATE kuis SET judul = ?, jenis = ?, buka_at = ?, tutup_at = ?, durasi_menit = ?, acak = ?, maks_percobaan = ?, syarat_presensi = ? WHERE id = ? AND course_id = ?", [...data, id, courseId]);
      await catatAudit(user.id, "kuis_ubah", `kuis #${id}`, undefined, data);
      return "Pengaturan kuis disimpan.";
    }
    const [h] = await db.execute<ResultSetHeader>(
      "INSERT INTO kuis (judul, jenis, buka_at, tutup_at, durasi_menit, acak, maks_percobaan, syarat_presensi, course_id, dibuat_oleh) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [...data, courseId, user.id],
    );
    await catatAudit(user.id, "kuis_buat", `kuis #${h.insertId}`, undefined, data);
    return "Kuis dibuat. Pilih soal dari bank soal lalu publikasikan.";
  });
}

/** Memilih soal dari bank soal mata kuliah kelas ini (urutan sesuai centang). */
export async function aturSoalKuis(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser();
  return jalankan(async () => {
    const kuisId = idDari(formData, "kuis_id");
    const k = await queryOne<{ course_id: number; kode_mk: string; ada_attempt: number }>(
      "SELECT k.course_id, c.kode_mk, EXISTS (SELECT 1 FROM attempt a WHERE a.kuis_id = k.id) AS ada_attempt FROM kuis k JOIN courses c ON c.id = k.course_id WHERE k.id = ?",
      [kuisId],
    );
    if (!k) throw new GagalAksi("Kuis tidak ditemukan.");
    await wajibDosen(user, k.course_id);
    if (Number(k.ada_attempt)) throw new GagalAksi("Kuis sudah dikerjakan mahasiswa; soal tidak dapat diubah.");
    const ids = formData.getAll("soal_id").map(Number).filter((n) => Number.isInteger(n) && n > 0);
    if (ids.length === 0) throw new GagalAksi("Pilih minimal satu soal.");
    const valid = await query<{ id: number }>("SELECT id FROM bank_soal WHERE id IN (?) AND kode_mk = ?", [ids, k.kode_mk]);
    if (valid.length !== ids.length) throw new GagalAksi("Ada soal yang bukan dari bank soal mata kuliah ini.");
    await withTransaction(async (conn) => {
      await conn.execute("DELETE FROM kuis_soal WHERE kuis_id = ?", [kuisId]);
      for (const [i, id] of ids.entries()) await conn.execute("INSERT INTO kuis_soal (kuis_id, soal_id, urutan) VALUES (?, ?, ?)", [kuisId, id, i + 1]);
      await catatAudit(user.id, "kuis_soal", `kuis #${kuisId}: ${ids.length} soal`, conn, ids);
    });
    return `${ids.length} soal dipasang.`;
  });
}

export async function publikasiKuis(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser();
  return jalankan(async () => {
    const kuisId = idDari(formData, "kuis_id");
    const k = await queryOne<{ course_id: number; judul: string; dipublikasi: number; soal: number; tutup_at: string }>(
      "SELECT course_id, judul, dipublikasi, (SELECT COUNT(*) FROM kuis_soal WHERE kuis_id = kuis.id) AS soal, tutup_at FROM kuis WHERE id = ?",
      [kuisId],
    );
    if (!k) throw new GagalAksi("Kuis tidak ditemukan.");
    await wajibDosen(user, k.course_id);
    const publik = formData.get("dipublikasi") === "1" ? 1 : 0;
    if (publik && !Number(k.soal)) throw new GagalAksi("Kuis belum memiliki soal.");
    await db.execute("UPDATE kuis SET dipublikasi = ? WHERE id = ?", [publik, kuisId]);
    await catatAudit(user.id, "kuis_publikasi", `kuis #${kuisId} → ${publik}`);
    if (publik) await kabariPeserta(null, k.course_id, "Kuis/ujian baru", `${k.judul} · tutup ${k.tutup_at}`, `/kelas/${k.course_id}/kuis/${kuisId}`);
    return publik ? "Kuis dipublikasikan." : "Kuis disembunyikan.";
  });
}

/** Mulai (atau lanjutkan) percobaan; timer mengacu waktu server dan tidak melewati jadwal tutup (FR-EL-19). */
export async function mulaiKuis(formData: FormData) {
  const user = await requireUser();
  const kuisId = Number(formData.get("kuis_id"));
  const k = await queryOne<{ course_id: number; acak: number; durasi_menit: number; maks_percobaan: number; buka: number; tutup: number; dipublikasi: number; syarat_presensi: number }>(
    "SELECT course_id, acak, durasi_menit, maks_percobaan, buka_at <= NOW() AS buka, tutup_at > NOW() AS tutup, dipublikasi, syarat_presensi FROM kuis WHERE id = ?",
    [kuisId],
  );
  if (!k || !k.dipublikasi) redirect("/kelas");
  const { peran } = await aksesKelas(user, k.course_id);
  const kembali = `/kelas/${k.course_id}/kuis/${kuisId}`;
  if (peran !== "mahasiswa" || !k.buka || !k.tutup) redirect(`${kembali}?galat=jadwal`);
  if (k.syarat_presensi) {
    const min = Number((await queryOne<{ nilai: string }>("SELECT nilai FROM pengaturan WHERE kunci = 'presensi_minimal_persen'"))?.nilai ?? 75);
    const r = await queryOne<{ hadir: number; total: number }>(
      `SELECT SUM(pr.status = 'hadir' AND pr.sidik_user_id = ?) AS hadir, COUNT(DISTINCT pr.pertemuan_id) AS total
         FROM presensi pr JOIN pertemuan p ON p.id = pr.pertemuan_id WHERE p.course_id = ?`,
      [user.sidikUserId, k.course_id],
    );
    if (Number(r?.total) > 0 && (Number(r?.hadir) / Number(r?.total)) * 100 < min) redirect(`${kembali}?galat=presensi`);
  }
  const attemptId = await withTransaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>("SELECT id, status FROM attempt WHERE kuis_id = ? AND sidik_user_id = ? ORDER BY ke FOR UPDATE", [kuisId, user.sidikUserId]);
    const jalan = rows.find((r) => r.status === "berlangsung");
    if (jalan) return Number(jalan.id);
    if (rows.length >= k.maks_percobaan) return null;
    const [soal] = await conn.query<RowDataPacket[]>("SELECT soal_id FROM kuis_soal WHERE kuis_id = ? ORDER BY urutan", [kuisId]);
    const ids = soal.map((s) => Number(s.soal_id));
    if (k.acak) for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    const [h] = await conn.execute<ResultSetHeader>(
      `INSERT INTO attempt (kuis_id, sidik_user_id, ke, urutan_soal, jawaban, mulai_at, batas_at)
       SELECT ?, ?, ?, ?, '{}', NOW(3), LEAST(NOW(3) + INTERVAL ? MINUTE, tutup_at) FROM kuis WHERE id = ?`,
      [kuisId, user.sidikUserId, rows.length + 1, JSON.stringify(ids), k.durasi_menit, kuisId],
    );
    return h.insertId;
  });
  if (!attemptId) redirect(`${kembali}?galat=percobaan`);
  redirect(`${kembali}/kerjakan/${attemptId}`);
}

/** Autosave jawaban berkala (FR-EL-19). Ditolak setelah batas waktu server; jawaban terakhir tetap tersimpan. */
export async function simpanJawaban(attemptId: number, jawaban: Record<string, string>, selesai: boolean) {
  const user = await requireUser();
  const bersih = Object.fromEntries(Object.entries(jawaban).filter(([k]) => /^\d+$/.test(k)).map(([k, v]) => [k, String(v).slice(0, 20000)]));
  return withTransaction(async (conn) => {
    const [[a]] = await conn.query<RowDataPacket[]>(
      "SELECT id, status, batas_at > NOW(3) AS masih FROM attempt WHERE id = ? AND sidik_user_id = ? FOR UPDATE",
      [attemptId, user.sidikUserId],
    );
    if (!a) return { ok: false, pesan: "Percobaan tidak ditemukan." };
    if (a.status !== "berlangsung") return { ok: false, selesai: true, pesan: "Percobaan sudah selesai." };
    if (a.masih) await conn.execute("UPDATE attempt SET jawaban = ?, disimpan_at = NOW(3) WHERE id = ?", [JSON.stringify(bersih), attemptId]);
    if (selesai || !a.masih) {
      const hasil = await selesaikanAttempt(conn, attemptId);
      return { ok: true, selesai: true, nilai: hasil.menunggu ? null : hasil.nilai, pesan: a.masih ? "Jawaban dikumpulkan." : "Waktu habis; jawaban terakhir yang tersimpan dikumpulkan." };
    }
    return { ok: true, selesai: false, pesan: "Tersimpan" };
  });
}

/** FR-EL-08: penilaian manual esai; nilai attempt dihitung ulang. Tercatat di audit (FR-EL-24). */
export async function nilaiEsai(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser();
  return jalankan(async () => {
    const attemptId = idDari(formData, "attempt_id");
    const a = await queryOne<{ course_id: number; nilai_esai: string | null }>(
      "SELECT k.course_id, a.nilai_esai FROM attempt a JOIN kuis k ON k.id = a.kuis_id WHERE a.id = ? AND a.status <> 'berlangsung'",
      [attemptId],
    );
    if (!a) throw new GagalAksi("Percobaan tidak ditemukan.");
    const { course } = await wajibDosen(user, a.course_id);
    if (course.nilai_terkunci) throw new GagalAksi("Nilai kelas sudah terkunci.");
    const esai: Record<string, number> = a.nilai_esai ? JSON.parse(a.nilai_esai) : {};
    for (const [k, v] of formData.entries()) {
      const m = /^esai_(\d+)$/.exec(k);
      if (m && String(v).trim() !== "") esai[m[1]] = Number(String(v).replace(",", "."));
    }
    return withTransaction(async (conn) => {
      await conn.execute("UPDATE attempt SET nilai_esai = ? WHERE id = ?", [JSON.stringify(esai), attemptId]);
      const h = await hitungSkor(conn, attemptId);
      await catatAudit(user.id, "nilai_esai", `attempt #${attemptId}`, conn, esai);
      return h.menunggu ? "Skor esai disimpan; masih ada esai yang belum dinilai." : `Penilaian selesai: ${h.nilai}.`;
    });
  });
}

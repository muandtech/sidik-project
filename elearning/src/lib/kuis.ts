import "server-only";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { db, query, withTransaction } from "@/lib/db";

// Kuis/ujian online (FR-EL-07/08/19, BR-EL-06): timer server, autosave, penilaian otomatis objektif.

export type Soal = { id: number; tipe: "pg" | "bs" | "isian" | "esai"; teks: string; opsi: string | null; kunci: string | null; skor: string };

export function opsiSoal(s: Pick<Soal, "opsi">): string[] {
  try {
    return s.opsi ? (JSON.parse(s.opsi) as string[]) : [];
  } catch {
    return [];
  }
}

/** Skor satu jawaban objektif; null untuk esai (dinilai dosen). */
export function nilaiJawaban(s: Soal, jawaban: string | undefined): number | null {
  if (s.tipe === "esai") return null;
  const j = (jawaban ?? "").trim().toLowerCase();
  if (!j) return 0;
  const benar =
    s.tipe === "isian"
      ? (s.kunci ?? "").split("|").map((k) => k.trim().toLowerCase()).filter(Boolean).includes(j)
      : (s.kunci ?? "").trim().toLowerCase() === j;
  return benar ? Number(s.skor) : 0;
}

/** Menghitung & menyimpan skor attempt; status "dinilai" bila tidak ada esai yang menunggu. */
export async function hitungSkor(conn: PoolConnection, attemptId: number) {
  const [[a]] = await conn.query<RowDataPacket[]>("SELECT urutan_soal, jawaban, nilai_esai FROM attempt WHERE id = ? FOR UPDATE", [attemptId]);
  const ids = JSON.parse(a.urutan_soal) as number[];
  const jawaban = (a.jawaban ? JSON.parse(a.jawaban) : {}) as Record<string, string>;
  const esai = (a.nilai_esai ? JSON.parse(a.nilai_esai) : {}) as Record<string, number>;
  const [soal] = await conn.query<(Soal & RowDataPacket)[]>("SELECT id, tipe, teks, opsi, kunci, skor FROM bank_soal WHERE id IN (?)", [ids.length ? ids : [0]]);
  let otomatis = 0;
  let skorEsai = 0;
  let maks = 0;
  let menunggu = false;
  for (const s of soal) {
    maks += Number(s.skor);
    const n = nilaiJawaban(s, jawaban[s.id]);
    if (n !== null) otomatis += n;
    else if (esai[s.id] !== undefined) skorEsai += Math.min(Number(s.skor), Math.max(0, esai[s.id]));
    else if ((jawaban[s.id] ?? "").trim()) menunggu = true;
  }
  const nilai = maks > 0 ? Math.round(((otomatis + skorEsai) / maks) * 10000) / 100 : 0;
  await conn.execute("UPDATE attempt SET skor_otomatis = ?, skor_esai = ?, skor_maks = ?, nilai = ?, status = ? WHERE id = ?", [
    otomatis,
    skorEsai,
    maks,
    nilai,
    menunggu ? "selesai" : "dinilai",
    attemptId,
  ]);
  return { nilai, menunggu };
}

/** Menyelesaikan attempt: jawaban terakhir yang tersimpan otomatis dipakai bila waktu habis (BR-EL-06). */
export async function selesaikanAttempt(conn: PoolConnection, attemptId: number) {
  await conn.execute("UPDATE attempt SET selesai_at = LEAST(NOW(3), batas_at) WHERE id = ? AND selesai_at IS NULL", [attemptId]);
  return hitungSkor(conn, attemptId);
}

export async function selesaikanAttemptKedaluwarsa() {
  const habis = await query<{ id: number }>("SELECT id FROM attempt WHERE status = 'berlangsung' AND batas_at < NOW(3) LIMIT 500");
  for (const a of habis) await withTransaction((conn) => selesaikanAttempt(conn, a.id));
  return habis.length;
}

/** Sisa waktu (detik) menurut jam server; dipakai klien untuk menampilkan hitung mundur. */
export async function sisaDetik(attemptId: number) {
  const [[r]] = await db.query<RowDataPacket[]>("SELECT GREATEST(0, TIMESTAMPDIFF(SECOND, NOW(3), batas_at)) AS s FROM attempt WHERE id = ?", [attemptId]);
  return Number(r?.s ?? 0);
}

import type { RowDataPacket } from "mysql2/promise";
import { jsonGalat, requireService } from "@/lib/api-integrasi";
import { dalamPeriode, getSkalaNilai, konversiNilai, type TahunAkademik } from "@/lib/akademik";
import { db, queryOne, withTransaction } from "@/lib/db";

type Baris = { nim?: unknown; nilai_angka?: unknown };

/**
 * FR-API-03 / UC-SD-16: menerima batch nilai akhir dari E-Learning dengan header Idempotency-Key.
 * Batch ditolak seluruhnya bila di luar periode input nilai, peserta tidak cocok, atau nilai sudah divalidasi.
 * Nilai yang diterima berstatus "diajukan" (draf resmi) sampai divalidasi Kaprodi/BAAK.
 */
export async function POST(req: Request) {
  const auth = await requireService(req, "nilai:write");
  if ("galat" in auth) return auth.galat;
  const key = req.headers.get("idempotency-key")?.trim() ?? "";
  if (!/^[\w.:-]{8,100}$/.test(key)) return jsonGalat(400, "invalid_request", "Header Idempotency-Key wajib (8–100 karakter).");

  // Key sama → balasan yang sama (tidak diproses dua kali).
  const lama = await queryOne<{ respons: string }>("SELECT respons FROM nilai_batch WHERE client_id = ? AND idempotency_key = ?", [auth.clientId, key]);
  if (lama) return Response.json(JSON.parse(lama.respons), { headers: { "Idempotent-Replayed": "true" } });

  let body: { kelas_id?: unknown; nilai?: Baris[] };
  try {
    body = await req.json();
  } catch {
    return jsonGalat(400, "invalid_request", "Body harus JSON.");
  }
  const kelasId = Number(body.kelas_id);
  if (!Number.isInteger(kelasId) || !Array.isArray(body.nilai) || body.nilai.length === 0 || body.nilai.length > 1000) {
    return jsonGalat(400, "invalid_request", "Format: { kelas_id: number, nilai: [{ nim, nilai_angka }] } (maks 1000 baris).");
  }

  const skala = await getSkalaNilai();
  const hasil = await withTransaction(async (conn) => {
    const [[kelas]] = await conn.query<(RowDataPacket & { id: number; ta_id: number; kaprodi_id: number | null; kode: string })[]>(
      `SELECT kl.id, kl.tahun_akademik_id AS ta_id, p.kaprodi_id, CONCAT(mk.kode, ' ', mk.nama, ' kelas ', kl.nama) AS kode
         FROM kelas kl JOIN mata_kuliah mk ON mk.id = kl.mk_id JOIN kurikulum ku ON ku.id = mk.kurikulum_id
         JOIN prodi p ON p.id = ku.prodi_id WHERE kl.id = ? FOR UPDATE`,
      [kelasId],
    );
    const [[ta]] = await conn.query<(TahunAkademik & RowDataPacket)[]>("SELECT * FROM tahun_akademik WHERE id = ?", [kelas?.ta_id ?? 0]);
    const galat: { nim: string; alasan: string }[] = [];
    if (!kelas) return { status: "ditolak" as const, galat: [{ nim: "-", alasan: "Kelas tidak ditemukan." }], jumlah: 0 };
    if (!ta?.aktif || !dalamPeriode(ta, "nilai")) {
      return { status: "ditolak" as const, galat: [{ nim: "-", alasan: "Di luar periode input nilai." }], jumlah: 0 };
    }
    const [peserta] = await conn.query<RowDataPacket[]>(
      `SELECT kd.id AS krs_detail_id, m.nim, n.status FROM krs_detail kd JOIN krs k ON k.id = kd.krs_id
         JOIN mahasiswa m ON m.id = k.mahasiswa_id LEFT JOIN nilai n ON n.krs_detail_id = kd.id
        WHERE kd.kelas_id = ? AND k.status = 'disetujui' FOR UPDATE`,
      [kelasId],
    );
    const peta = new Map(peserta.map((p) => [String(p.nim), p]));
    const valid: { krs_detail_id: number; angka: number }[] = [];
    const dilihat = new Set<string>();
    for (const b of body.nilai!) {
      const nim = String(b.nim ?? "");
      const angka = Number(b.nilai_angka);
      const p = peta.get(nim);
      if (dilihat.has(nim)) galat.push({ nim, alasan: "NIM ganda dalam batch." });
      else if (!p) galat.push({ nim, alasan: "Bukan peserta kelas (KRS disetujui)." });
      else if (p.status === "divalidasi" || p.status === "dipublikasi") galat.push({ nim, alasan: "Nilai sudah divalidasi/terkunci di SIDIK." });
      else if (!Number.isFinite(angka) || angka < 0 || angka > 100) galat.push({ nim, alasan: "nilai_angka harus 0–100." });
      else valid.push({ krs_detail_id: p.krs_detail_id, angka });
      dilihat.add(nim);
    }
    if (galat.length) return { status: "ditolak" as const, galat, jumlah: 0 };
    for (const v of valid) {
      const { huruf, bobot } = konversiNilai(v.angka, skala);
      await conn.execute(
        `INSERT INTO nilai (krs_detail_id, nilai_angka, nilai_huruf, bobot, status, sumber) VALUES (?, ?, ?, ?, 'diajukan', 'elearning')
         ON DUPLICATE KEY UPDATE nilai_angka = VALUES(nilai_angka), nilai_huruf = VALUES(nilai_huruf), bobot = VALUES(bobot),
           status = 'diajukan', sumber = 'elearning', divalidasi_oleh = NULL`,
        [v.krs_detail_id, v.angka, huruf, bobot],
      );
    }
    await conn.execute(
      `INSERT INTO notifikasi (user_id, judul, pesan, tipe, tautan)
       SELECT d.user_id, 'Nilai dari E-Learning Menunggu Validasi', ?, 'info', ? FROM dosen d WHERE d.id = ? AND d.user_id IS NOT NULL`,
      [`${kelas.kode}: ${valid.length} nilai diterima dari E-Learning.`, `/staf/nilai/${kelas.id}`, kelas.kaprodi_id ?? 0],
    );
    return { status: "diterima" as const, galat, jumlah: valid.length };
  });

  const respons = {
    status: hasil.status,
    kelas_id: kelasId,
    diterima: hasil.jumlah,
    status_nilai: hasil.status === "diterima" ? "menunggu_validasi" : null,
    errors: hasil.galat,
  };
  await db.execute(
    "INSERT INTO nilai_batch (client_id, idempotency_key, kelas_id, status, jumlah, respons) VALUES (?, ?, ?, ?, ?, ?)",
    [auth.clientId, key, kelasId, hasil.status, hasil.jumlah, JSON.stringify(respons)],
  );
  return Response.json(respons, { status: hasil.status === "diterima" ? 200 : 422 });
}

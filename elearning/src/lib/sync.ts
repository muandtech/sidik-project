import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { db, query, queryOne, withTransaction } from "@/lib/db";
import { apiSidik } from "@/lib/sidik";

// Sync Worker (UC-EL-03, FR-EL-01, FR-EL-21): kelas & peserta dari Integration API SIDIK.

type KelasSidik = {
  id: number;
  kode_kelas: string;
  nama_kelas: string;
  kode_mk: string;
  nama_mk: string;
  sks: number;
  semester: number;
  prodi: string;
  dosen_user_id: number | null;
  dosen_nidn: string | null;
  dosen_nama: string | null;
  jadwal: unknown[];
};
type PesertaSidik = { user_id: number; nim: string; nama: string; email: string };

export async function catatSync(tipe: string, ref: string | null, status: "sukses" | "gagal", pesan: string) {
  await db.execute("INSERT INTO sync_log (tipe, ref, status, pesan) VALUES (?, ?, ?, ?)", [tipe, ref, status, pesan.slice(0, 500)]);
}

async function bobotDefault() {
  const r = await queryOne<{ nilai: string }>("SELECT nilai FROM pengaturan WHERE kunci = 'bobot_default'");
  return (r?.nilai ?? "tugas:20,kuis:10,presensi:10,uts:25,uas:35").split(",").map((x) => x.split(":")) as [string, string][];
}

/** Menarik kelas terpublikasi; kelas baru mendapat pertemuan default dan bobot komponen default. */
export async function syncKelas(opsi: { semua?: boolean } = {}) {
  const terakhir = opsi.semua ? null : await queryOne<{ t: string }>("SELECT DATE_FORMAT(MAX(created_at) - INTERVAL 5 MINUTE, '%Y-%m-%dT%H:%i:%s+07:00') AS t FROM sync_log WHERE tipe = 'kelas' AND status = 'sukses'");
  const path = `/kelas${terakhir?.t ? `?updated_since=${encodeURIComponent(terakhir.t)}` : ""}`;
  try {
    const { status, data } = await apiSidik<{ tahun_akademik: string; data: KelasSidik[]; message?: string }>(path);
    if (status !== 200) throw new Error(data.message ?? `HTTP ${status}`);
    const jumlahPertemuan = Number((await queryOne<{ nilai: string }>("SELECT nilai FROM pengaturan WHERE kunci = 'jumlah_pertemuan'"))?.nilai ?? 16);
    const bobot = await bobotDefault();
    const berubah: number[] = [];
    for (const k of data.data) {
      const id = await withTransaction(async (conn) => {
        await conn.execute(
          `INSERT INTO courses (sidik_kelas_id, kode_kelas, kode_mk, nama_mk, nama_kelas, sks, semester, prodi, tahun_akademik, jadwal)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE kode_kelas = VALUES(kode_kelas), kode_mk = VALUES(kode_mk), nama_mk = VALUES(nama_mk),
             nama_kelas = VALUES(nama_kelas), sks = VALUES(sks), semester = VALUES(semester), prodi = VALUES(prodi),
             tahun_akademik = VALUES(tahun_akademik), jadwal = VALUES(jadwal), status = 'aktif', synced_at = NOW()`,
          [k.id, k.kode_kelas, k.kode_mk, k.nama_mk, k.nama_kelas, k.sks, k.semester, k.prodi, data.tahun_akademik, JSON.stringify(k.jadwal)],
        );
        const [[c]] = await conn.query<RowDataPacket[]>("SELECT id FROM courses WHERE sidik_kelas_id = ?", [k.id]);
        await conn.execute("DELETE FROM course_teacher WHERE course_id = ?", [c.id]);
        if (k.dosen_user_id) {
          await conn.execute("INSERT INTO course_teacher (course_id, sidik_user_id, nidn, nama) VALUES (?, ?, ?, ?)", [c.id, k.dosen_user_id, k.dosen_nidn, k.dosen_nama ?? "-"]);
        }
        for (let i = 1; i <= jumlahPertemuan; i++) await conn.execute("INSERT IGNORE INTO pertemuan (course_id, ke) VALUES (?, ?)", [c.id, i]);
        for (const [komp, b] of bobot) await conn.execute("INSERT IGNORE INTO komponen_nilai (course_id, komponen, bobot) VALUES (?, ?, ?)", [c.id, komp, Number(b)]);
        return Number(c.id);
      });
      berubah.push(id);
    }
    // Kelas semester sebelumnya menjadi arsip (tetap dapat dibuka, BR-EL-07).
    await db.execute("UPDATE courses SET status = 'arsip' WHERE tahun_akademik < ? AND status = 'aktif'", [data.tahun_akademik]);
    await catatSync("kelas", data.tahun_akademik, "sukses", `${data.data.length} kelas diperbarui`);
    for (const id of berubah) await syncPeserta(id);
    return { kelas: data.data.length };
  } catch (e) {
    await catatSync("kelas", null, "gagal", e instanceof Error ? e.message : "gagal");
    throw e;
  }
}

/** Peserta = KRS disetujui; yang tidak lagi ada dinonaktifkan tanpa menghapus datanya (BR-EL-02). */
export async function syncPeserta(courseId: number) {
  const c = await queryOne<{ sidik_kelas_id: number; kode_kelas: string }>("SELECT sidik_kelas_id, kode_kelas FROM courses WHERE id = ?", [courseId]);
  if (!c) return;
  try {
    const { status, data } = await apiSidik<{ data: PesertaSidik[]; message?: string }>(`/kelas/${c.sidik_kelas_id}/peserta`);
    if (status !== 200) throw new Error(data.message ?? `HTTP ${status}`);
    await withTransaction(async (conn) => {
      for (const p of data.data) {
        await conn.execute(
          `INSERT INTO enrollment (course_id, sidik_user_id, nim, nama, email, status) VALUES (?, ?, ?, ?, ?, 'aktif')
           ON DUPLICATE KEY UPDATE nim = VALUES(nim), nama = VALUES(nama), email = VALUES(email), status = 'aktif', synced_at = NOW()`,
          [courseId, p.user_id, p.nim, p.nama, p.email],
        );
      }
      await conn.query("UPDATE enrollment SET status = 'nonaktif', synced_at = NOW() WHERE course_id = ? AND sidik_user_id NOT IN (?)", [
        courseId,
        data.data.length ? data.data.map((p) => p.user_id) : [0],
      ]);
    });
    await catatSync("peserta", c.kode_kelas, "sukses", `${data.data.length} peserta aktif`);
  } catch (e) {
    await catatSync("peserta", c.kode_kelas, "gagal", e instanceof Error ? e.message : "gagal");
  }
}

/** Status nilai di SIDIK; kelas terkunci setelah SIDIK mempublikasikan nilainya (FR-EL-20, BR-EL-05). */
export async function syncStatusNilai(courseId: number) {
  const c = await queryOne<{ sidik_kelas_id: number; kode_kelas: string }>("SELECT sidik_kelas_id, kode_kelas FROM courses WHERE id = ?", [courseId]);
  if (!c) return [];
  const { status, data } = await apiSidik<{ data: { nim: string; nilai_huruf: string | null; status: string }[] }>(`/nilai/status?kelas_id=${c.sidik_kelas_id}`);
  if (status !== 200) return [];
  const terbit = data.data.length > 0 && data.data.every((d) => d.status === "dipublikasi");
  await db.execute("UPDATE courses SET nilai_terkunci = ? WHERE id = ?", [terbit ? 1 : 0, courseId]);
  return data.data;
}

/** Event webhook dari SIDIK (FR-API-04). */
export async function prosesEvent(event: string, d: Record<string, unknown>) {
  if (event === "kelas.dipublikasi") return syncKelas();
  if (event === "krs.disetujui" || event === "krs.diubah") {
    const ids = (Array.isArray(d.kelas_id) ? d.kelas_id : [d.kelas_id]).map(Number);
    const courses = await query<{ id: number }>("SELECT id FROM courses WHERE sidik_kelas_id IN (?)", [ids.length ? ids : [0]]);
    if (courses.length < ids.length) await syncKelas(); // kelas belum dikenal → tarik dulu
    for (const c of await query<{ id: number }>("SELECT id FROM courses WHERE sidik_kelas_id IN (?)", [ids.length ? ids : [0]])) await syncPeserta(c.id);
    return;
  }
  if (event === "nilai.dipublikasi") {
    const c = await queryOne<{ id: number }>("SELECT id FROM courses WHERE sidik_kelas_id = ?", [Number(d.kelas_id)]);
    if (c) await syncStatusNilai(c.id);
    return;
  }
  if (event === "user.dinonaktifkan") {
    await db.execute("UPDATE users SET status = 'nonaktif' WHERE sidik_user_id = ?", [Number(d.user_id)]);
    await db.execute("DELETE s FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.sidik_user_id = ?", [Number(d.user_id)]);
  }
}

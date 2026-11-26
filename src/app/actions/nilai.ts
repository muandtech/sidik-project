"use server";

import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { GagalAksi, idDari, jalankan, teks, type AksiState } from "@/lib/aksi";
import { dalamPeriode, getSkalaNilai, getTahunAktif, konversiNilai, perbaruiIndeksMahasiswa } from "@/lib/akademik";
import { catatAudit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { catatEvent } from "@/lib/integrasi";
import { requireIzin } from "@/lib/rbac";
import type { SessionUser } from "@/lib/session";

type KelasNilai = RowDataPacket & {
  id: number;
  tahun_akademik_id: number;
  dosen_id: number | null;
  kaprodi_id: number | null;
  dosen_user_id: number | null;
  kode: string;
  nama_mk: string;
  kelas: string;
};

async function kunciKelas(conn: PoolConnection, kelasId: number) {
  const [[k]] = await conn.query<KelasNilai[]>(
    `SELECT kl.id, kl.tahun_akademik_id, kl.dosen_id, p.kaprodi_id, d.user_id AS dosen_user_id, mk.kode, mk.nama AS nama_mk, kl.nama AS kelas
       FROM kelas kl JOIN mata_kuliah mk ON mk.id = kl.mk_id JOIN kurikulum ku ON ku.id = mk.kurikulum_id
       JOIN prodi p ON p.id = ku.prodi_id LEFT JOIN dosen d ON d.id = kl.dosen_id
      WHERE kl.id = ? FOR UPDATE`,
    [kelasId],
  );
  if (!k) throw new GagalAksi("Kelas tidak ditemukan.");
  return k;
}

/** Peserta kelas dari KRS disetujui beserta status nilainya. */
async function pesertaKelas(conn: PoolConnection, kelasId: number) {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT kd.id AS krs_detail_id, k.mahasiswa_id, m.user_id, m.nama, n.id AS nilai_id, n.status, n.nilai_angka
       FROM krs_detail kd JOIN krs k ON k.id = kd.krs_id JOIN mahasiswa m ON m.id = k.mahasiswa_id
       LEFT JOIN nilai n ON n.krs_detail_id = kd.id
      WHERE kd.kelas_id = ? AND k.status = 'disetujui' FOR UPDATE`,
    [kelasId],
  );
  return rows;
}

const label = (k: KelasNilai) => `${k.kode} ${k.nama_mk} kelas ${k.kelas}`;

function bolehInput(user: SessionUser, k: KelasNilai) {
  return user.role === "baak" || (k.dosen_id !== null && k.dosen_id === user.dosenId);
}

/**
 * Dosen pengampu menyimpan/mengajukan nilai angka (FR-AK-20 jalur manual; E-Learning memakai Integration API).
 * Nilai dikonversi ke huruf (FR-AK-14). Hanya di periode input nilai dan selama belum divalidasi.
 */
export async function simpanNilai(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("nilai", "C");
  return jalankan(async () => {
    const kelasId = idDari(formData, "kelas_id");
    const ajukan = formData.get("aksi") === "ajukan";
    const skala = await getSkalaNilai();
    const ta = await getTahunAktif();

    return withTransaction(async (conn) => {
      const k = await kunciKelas(conn, kelasId);
      if (!bolehInput(user, k)) throw new GagalAksi("Anda bukan dosen pengampu kelas ini.");
      if (user.role !== "baak" && (k.tahun_akademik_id !== ta?.id || !dalamPeriode(ta, "nilai"))) {
        throw new GagalAksi("Di luar periode input nilai.");
      }
      const peserta = await pesertaKelas(conn, kelasId);
      if (peserta.length === 0) throw new GagalAksi("Kelas belum memiliki peserta dengan KRS disetujui.");
      if (peserta.some((p) => p.status === "divalidasi" || p.status === "dipublikasi")) {
        throw new GagalAksi("Nilai kelas ini sudah divalidasi sehingga terkunci.");
      }

      let terisi = 0;
      for (const p of peserta) {
        const mentah = String(formData.get(`nilai_${p.krs_detail_id}`) ?? "").trim().replace(",", ".");
        if (mentah === "") {
          if (ajukan) throw new GagalAksi(`Nilai ${p.nama} belum diisi. Semua peserta harus dinilai sebelum diajukan.`);
          continue;
        }
        const angka = Number(mentah);
        if (!Number.isFinite(angka) || angka < 0 || angka > 100) throw new GagalAksi(`Nilai ${p.nama} harus 0–100.`);
        const { huruf, bobot } = konversiNilai(angka, skala);
        await conn.execute(
          `INSERT INTO nilai (krs_detail_id, nilai_angka, nilai_huruf, bobot, status, sumber, diinput_oleh)
           VALUES (?, ?, ?, ?, ?, 'manual', ?)
           ON DUPLICATE KEY UPDATE nilai_angka = VALUES(nilai_angka), nilai_huruf = VALUES(nilai_huruf), bobot = VALUES(bobot),
             status = VALUES(status), sumber = 'manual', diinput_oleh = VALUES(diinput_oleh)`,
          [p.krs_detail_id, angka, huruf, bobot, ajukan ? "diajukan" : "draf", user.userId],
        );
        terisi++;
      }
      await catatAudit(user.userId, ajukan ? "nilai_ajukan" : "nilai_simpan", `${label(k)} · ${terisi} nilai`, conn);
      if (ajukan) {
        await conn.execute(
          `INSERT INTO notifikasi (user_id, judul, pesan, tipe, tautan)
           SELECT d.user_id, 'Nilai Menunggu Validasi', ?, 'info', ? FROM dosen d WHERE d.id = ? AND d.user_id IS NOT NULL`,
          [`${label(k)} diajukan untuk divalidasi.`, `/staf/nilai/${k.id}`, k.kaprodi_id ?? 0],
        );
        return `Nilai ${terisi} mahasiswa diajukan ke Kaprodi untuk divalidasi.`;
      }
      return `Draf nilai disimpan (${terisi} dari ${peserta.length} mahasiswa).`;
    });
  });
}

/** Kaprodi (prodinya) atau BAAK memvalidasi nilai yang diajukan, atau mengembalikannya untuk revisi (UC-SD-16). */
export async function validasiNilai(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("nilai", "A");
  return jalankan(async () => {
    const kelasId = idDari(formData, "kelas_id");
    const setuju = formData.get("keputusan") === "validasi";
    const catatan = teks(formData, "catatan", 200);
    if (!setuju && catatan.length < 5) throw new GagalAksi("Tulis catatan revisi untuk dosen (minimal 5 karakter).");
    return withTransaction(async (conn) => {
      const k = await kunciKelas(conn, kelasId);
      if (!(user.role === "baak" || (user.role === "kaprodi" && k.kaprodi_id === user.dosenId))) {
        throw new GagalAksi("Kelas ini bukan lingkup validasi Anda.");
      }
      const peserta = await pesertaKelas(conn, kelasId);
      if (!peserta.length || peserta.some((p) => p.status !== "diajukan")) {
        throw new GagalAksi("Nilai kelas ini belum lengkap diajukan dosen.");
      }
      await conn.query(
        `UPDATE nilai SET status = ?, divalidasi_oleh = ? WHERE krs_detail_id IN (?)`,
        [setuju ? "divalidasi" : "draf", setuju ? user.userId : null, peserta.map((p) => p.krs_detail_id)],
      );
      if (k.dosen_user_id) {
        await conn.execute("INSERT INTO notifikasi (user_id, judul, pesan, tipe, tautan) VALUES (?, ?, ?, ?, ?)", [
          k.dosen_user_id,
          setuju ? "Nilai Divalidasi" : "Nilai Dikembalikan untuk Revisi",
          setuju ? `${label(k)} telah divalidasi dan menunggu publikasi BAAK.` : `${label(k)}: ${catatan}`,
          setuju ? "info" : "peringatan",
          `/staf/nilai/${k.id}`,
        ]);
      }
      await catatAudit(user.userId, setuju ? "nilai_validasi" : "nilai_kembalikan", `${label(k)}${catatan ? ` · ${catatan}` : ""}`, conn);
      return setuju ? "Nilai divalidasi. BAAK dapat mempublikasikannya." : "Nilai dikembalikan ke dosen untuk revisi.";
    });
  });
}

/**
 * BAAK mempublikasikan nilai tervalidasi: nilai terkunci (BR-SD-07), IPS/IPK dihitung ulang, KHS terbit,
 * mahasiswa diberi notifikasi, dan status publikasi dikirim ke E-Learning (event nilai.dipublikasi).
 */
export async function publikasiNilai(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("nilai", "U");
  return jalankan(async () => {
    if (user.role !== "baak") throw new GagalAksi("Publikasi nilai dilakukan oleh BAAK.");
    const ids = formData.getAll("kelas_id").map(Number).filter((n) => Number.isInteger(n) && n > 0);
    if (ids.length === 0) throw new GagalAksi("Pilih minimal satu kelas.");
    return withTransaction(async (conn) => {
      const mahasiswa: number[] = [];
      for (const id of ids) {
        const k = await kunciKelas(conn, id);
        const peserta = await pesertaKelas(conn, id);
        if (!peserta.length || peserta.some((p) => p.status !== "divalidasi")) {
          throw new GagalAksi(`${label(k)} belum divalidasi seluruhnya.`);
        }
        await conn.query("UPDATE nilai SET status = 'dipublikasi', dipublikasi_at = NOW() WHERE krs_detail_id IN (?)", [
          peserta.map((p) => p.krs_detail_id),
        ]);
        for (const p of peserta) {
          mahasiswa.push(Number(p.mahasiswa_id));
          await conn.execute("INSERT INTO notifikasi (user_id, judul, pesan, tipe, tautan) VALUES (?, 'Nilai Terbit', ?, 'info', '/akademik/khs')", [
            p.user_id,
            `Nilai ${k.kode} ${k.nama_mk} telah dipublikasikan.`,
          ]);
        }
        await catatEvent(conn, "nilai.dipublikasi", { kelas_id: id });
        await catatAudit(user.userId, "nilai_publikasi", label(k), conn);
      }
      await perbaruiIndeksMahasiswa(conn, mahasiswa);
      return `Nilai ${ids.length} kelas dipublikasikan. KHS mahasiswa telah terbit.`;
    });
  });
}

/** FR-AK-16 / BR-SD-07: koreksi nilai pascapublikasi hanya oleh BAAK dengan alasan tercatat. */
export async function koreksiNilai(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("nilai", "U");
  return jalankan(async () => {
    if (user.role !== "baak") throw new GagalAksi("Koreksi nilai terpublikasi hanya oleh BAAK.");
    const detailId = idDari(formData, "krs_detail_id");
    const alasan = teks(formData, "alasan", 200);
    if (alasan.length < 5) throw new GagalAksi("Alasan koreksi wajib diisi (minimal 5 karakter).");
    const angka = Number(String(formData.get("nilai_angka") ?? "").replace(",", "."));
    if (!Number.isFinite(angka) || angka < 0 || angka > 100) throw new GagalAksi("Nilai harus 0–100.");
    const { huruf, bobot } = konversiNilai(angka, await getSkalaNilai());
    return withTransaction(async (conn) => {
      const [[lama]] = await conn.query<RowDataPacket[]>(
        `SELECT n.*, k.mahasiswa_id, m.user_id, mk.kode FROM nilai n JOIN krs_detail kd ON kd.id = n.krs_detail_id
           JOIN krs k ON k.id = kd.krs_id JOIN mahasiswa m ON m.id = k.mahasiswa_id
           JOIN kelas kl ON kl.id = kd.kelas_id JOIN mata_kuliah mk ON mk.id = kl.mk_id
          WHERE n.krs_detail_id = ? FOR UPDATE`,
        [detailId],
      );
      if (!lama || lama.status !== "dipublikasi") throw new GagalAksi("Hanya nilai terpublikasi yang dikoreksi lewat sini.");
      await conn.execute("UPDATE nilai SET nilai_angka = ?, nilai_huruf = ?, bobot = ? WHERE krs_detail_id = ?", [angka, huruf, bobot, detailId]);
      await perbaruiIndeksMahasiswa(conn, [Number(lama.mahasiswa_id)]);
      await conn.execute("INSERT INTO notifikasi (user_id, judul, pesan, tipe, tautan) VALUES (?, 'Koreksi Nilai', ?, 'peringatan', '/akademik/khs')", [
        lama.user_id,
        `Nilai ${lama.kode} dikoreksi dari ${lama.nilai_huruf} menjadi ${huruf}. Alasan: ${alasan}`,
      ]);
      await catatAudit(user.userId, "nilai_koreksi", `${lama.kode} · ${lama.nilai_huruf} → ${huruf} · ${alasan}`, conn, {
        lama: { nilai_angka: lama.nilai_angka, nilai_huruf: lama.nilai_huruf },
        baru: { nilai_angka: angka, nilai_huruf: huruf },
      });
      return `Nilai dikoreksi menjadi ${huruf} (${angka}). IPK mahasiswa diperbarui.`;
    });
  });
}

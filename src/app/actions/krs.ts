"use server";

import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { GagalAksi, idDari, jalankan, teks, type AksiState } from "@/lib/aksi";
import { getTahunAktif } from "@/lib/akademik";
import { catatAudit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { catatEvent } from "@/lib/integrasi";
import {
  cariBentrok,
  cekKelayakan,
  getKrs,
  getMhsKrs,
  getPenawaran,
  getPerubahanTerakhir,
  hitungMaksSks,
  hitungUlangTerisi,
  kelasKrs,
  kelasPerubahan,
  sqlKursiTerpakai,
} from "@/lib/krs";
import { requireIzin } from "@/lib/rbac";

/**
 * Mahasiswa menyimpan draf atau mengajukan KRS (SD-S2-09); untuk KRS yang sudah disetujui, mengajukan perubahan
 * tambah/batal ke Kaprodi tanpa mengubah KRS yang berlaku. Seluruh validasi diulang di server.
 */
export async function simpanKrs(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("krs", "C");
  if (!user.mahasiswaId) throw new Error("Akun ini tidak terhubung dengan data mahasiswa.");
  const mahasiswaId = user.mahasiswaId;
  return jalankan(async () => {
    const ajukan = formData.get("aksi") === "ajukan";
    const dipilih = [...new Set(formData.getAll("kelas_id").map(Number).filter((n) => Number.isInteger(n) && n > 0))];
    const ta = await getTahunAktif();
    const mhs = await getMhsKrs(mahasiswaId);
    if (!ta || !mhs) throw new GagalAksi("Belum ada semester aktif.");
    const krsLama = await getKrs(mhs.id, ta.id);
    const layak = cekKelayakan(mhs, ta, krsLama, krsLama ? await getPerubahanTerakhir(krsLama.id) : null);
    if (!layak.boleh) throw new GagalAksi(layak.alasan.join(" "));
    if (ajukan && dipilih.length === 0) throw new GagalAksi("Pilih minimal satu mata kuliah sebelum mengajukan.");

    const penawaran = await getPenawaran(mhs, ta);
    const kelas = dipilih.map((id) => {
      const k = penawaran.find((p) => p.kelas_id === id);
      if (!k) throw new GagalAksi("Ada kelas yang tidak ditawarkan untuk Anda. Muat ulang halaman.");
      return k;
    });
    const mkGanda = kelas.find((k, i) => kelas.findIndex((x) => x.mk_id === k.mk_id) !== i);
    if (mkGanda) throw new GagalAksi(`${mkGanda.kode} dipilih lebih dari satu kelas.`);
    const pra = kelas.find((k) => k.prasyarat);
    if (pra) throw new GagalAksi(`${pra.kode} ${pra.nama}: ${pra.prasyarat}.`);
    const bentrok = cariBentrok(kelas);
    if (bentrok.length) throw new GagalAksi(`Jadwal bentrok: ${bentrok.join("; ")}.`);
    const semesterKe = krsLama?.semester_ke ?? mhs.semester;
    const { maks, ips } = await hitungMaksSks(mhs, ta, semesterKe);
    const total = kelas.reduce((n, k) => n + k.sks, 0);
    if (total > maks) throw new GagalAksi(`Total ${total} SKS melebihi batas ${maks} SKS${ips !== null ? ` (IPS lalu ${ips.toFixed(2)})` : ""}.`);

    return withTransaction(async (conn) => {
      // BR-SD-01: satu KRS per mahasiswa per TA; baris dikunci agar dua pengiriman bersamaan tidak bentrok.
      await conn.execute(
        `INSERT INTO krs (mahasiswa_id, tahun_akademik_id, semester_ke, maks_sks, ips_acuan) VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE maks_sks = VALUES(maks_sks), ips_acuan = VALUES(ips_acuan)`,
        [mhs.id, ta.id, semesterKe, maks, ips],
      );
      const [[krs]] = await conn.query<RowDataPacket[]>(
        "SELECT id, status FROM krs WHERE mahasiswa_id = ? AND tahun_akademik_id = ? FOR UPDATE",
        [mhs.id, ta.id],
      );
      if (krs.status === "diajukan") throw new GagalAksi("KRS sedang menunggu persetujuan Dosen PA.");
      // Status bisa berubah di antara pengecekan kelayakan dan penguncian baris.
      if ((krs.status === "disetujui") !== (layak.mode === "perubahan")) {
        throw new GagalAksi("Status KRS baru saja berubah. Muat ulang halaman.");
      }
      if (layak.mode === "perubahan" && !ajukan) {
        throw new GagalAksi("Pada masa tambah/batal, perubahan KRS langsung diajukan ke Kaprodi.");
      }
      const lama = await kelasKrs(conn, krs.id);

      // Kuota dikunci saat diajukan: kunci baris kelas lalu cek sisa kursi tanpa menghitung KRS ini sendiri.
      if (ajukan) {
        const [cek] = await conn.query<RowDataPacket[]>(
          `SELECT kl.id, mk.kode, kl.nama, kl.kuota, ${sqlKursiTerpakai(true)} AS terpakai
             FROM kelas kl JOIN mata_kuliah mk ON mk.id = kl.mk_id WHERE kl.id IN (?) FOR UPDATE`,
          [krs.id, krs.id, dipilih],
        );
        // Kelas yang sudah dimiliki mahasiswa tidak perlu kursi baru.
        const penuh = cek.find((c) => !lama.includes(Number(c.id)) && Number(c.terpakai) >= Number(c.kuota));
        if (penuh) throw new GagalAksi(`Kelas ${penuh.kode} ${penuh.nama} sudah penuh. Pilih kelas lain.`);
      }

      if (layak.mode === "perubahan") {
        const [[menunggu]] = await conn.query<RowDataPacket[]>(
          "SELECT id FROM krs_perubahan WHERE krs_id = ? AND status = 'diajukan'",
          [krs.id],
        );
        if (menunggu) throw new GagalAksi("Perubahan KRS sedang menunggu persetujuan Kaprodi.");
        if (dipilih.length === lama.length && dipilih.every((id) => lama.includes(id))) {
          throw new GagalAksi("Belum ada perubahan dari KRS yang disetujui.");
        }
        const [[kaprodi]] = await conn.query<RowDataPacket[]>(
          "SELECT d.user_id FROM prodi p JOIN dosen d ON d.id = p.kaprodi_id WHERE p.id = ?",
          [mhs.prodi_id],
        );
        if (!kaprodi) throw new GagalAksi("Kaprodi program studi Anda belum ditetapkan. Hubungi BAAK.");
        const [hasil] = await conn.execute<ResultSetHeader>("INSERT INTO krs_perubahan (krs_id) VALUES (?)", [krs.id]);
        await conn.query("INSERT INTO krs_perubahan_detail (perubahan_id, kelas_id) VALUES ?", [dipilih.map((id) => [hasil.insertId, id])]);
        await hitungUlangTerisi(conn, dipilih);
        await catatAudit(user.userId, "krs_perubahan_ajukan", `KRS #${krs.id} · ${total} SKS · ${dipilih.length} kelas`, conn, {
          lama: { kelas: lama },
          baru: { kelas: dipilih },
        });
        if (kaprodi.user_id) {
          await conn.execute("INSERT INTO notifikasi (user_id, judul, pesan, tipe, tautan) VALUES (?, ?, ?, 'info', ?)", [
            kaprodi.user_id,
            `Perubahan KRS ${mhs.nama} Menunggu Persetujuan`,
            `${mhs.nim} mengajukan tambah/batal (${total} SKS).`,
            `/staf/krs/${krs.id}`,
          ]);
        }
        return `Perubahan KRS (${total} SKS) diajukan ke Kaprodi. KRS lama tetap berlaku sampai disetujui.`;
      }

      await conn.execute("DELETE FROM krs_detail WHERE krs_id = ? AND kelas_id NOT IN (?)", [krs.id, dipilih.length ? dipilih : [0]]);
      for (const id of dipilih) {
        await conn.execute("INSERT IGNORE INTO krs_detail (krs_id, kelas_id) VALUES (?, ?)", [krs.id, id]);
      }
      const statusBaru = ajukan ? "diajukan" : "draf";
      await conn.execute(
        `UPDATE krs SET status = ?, diajukan_at = IF(? = 'diajukan', NOW(), diajukan_at), catatan_pa = IF(? = 'diajukan', NULL, catatan_pa)
          WHERE id = ?`,
        [statusBaru, statusBaru, statusBaru, krs.id],
      );
      await hitungUlangTerisi(conn, [...lama, ...dipilih]);
      await catatAudit(user.userId, ajukan ? "krs_ajukan" : "krs_simpan", `KRS #${krs.id} · ${total} SKS · ${dipilih.length} kelas`, conn, {
        lama: { status: krs.status, kelas: lama },
        baru: { status: statusBaru, kelas: dipilih },
      });
      if (ajukan && mhs.dosen_pa_id) {
        await conn.execute(
          `INSERT INTO notifikasi (user_id, judul, pesan, tipe, tautan)
           SELECT user_id, ?, ?, 'info', ? FROM dosen WHERE id = ? AND user_id IS NOT NULL`,
          [`KRS ${mhs.nama} Menunggu Persetujuan`, `${mhs.nim} mengajukan ${total} SKS.`, `/staf/krs/${krs.id}`, mhs.dosen_pa_id],
        );
      }
      if (ajukan) return `KRS ${total} SKS diajukan ke Dosen PA. Kursi kelas sudah dikunci untuk Anda.`;
      return `Draf KRS disimpan (${total} SKS). Jangan lupa mengajukan ke Dosen PA.`;
    });
  });
}

/** Menarik pengajuan yang belum diproses: KRS awal kembali draf; usulan perubahan dibatalkan. Kursi dilepas. */
export async function tarikPengajuanKrs(): Promise<AksiState> {
  const user = await requireIzin("krs", "U");
  return jalankan(async () => {
    const ta = await getTahunAktif();
    if (!ta || !user.mahasiswaId) throw new GagalAksi("Belum ada semester aktif.");
    return withTransaction(async (conn) => {
      const [[krs]] = await conn.query<RowDataPacket[]>(
        "SELECT id, status FROM krs WHERE mahasiswa_id = ? AND tahun_akademik_id = ? FOR UPDATE",
        [user.mahasiswaId, ta.id],
      );
      if (krs?.status === "disetujui") {
        const [[p]] = await conn.query<RowDataPacket[]>(
          "SELECT id FROM krs_perubahan WHERE krs_id = ? AND status = 'diajukan' FOR UPDATE",
          [krs.id],
        );
        if (!p) throw new GagalAksi("Tidak ada pengajuan yang dapat ditarik.");
        const kelas = await kelasPerubahan(conn, p.id);
        await conn.execute("UPDATE krs_perubahan SET status = 'ditarik' WHERE id = ?", [p.id]);
        await hitungUlangTerisi(conn, kelas);
        await catatAudit(user.userId, "krs_perubahan_tarik", `KRS #${krs.id}`, conn);
        return "Pengajuan perubahan ditarik. KRS yang disetujui tetap berlaku.";
      }
      if (!krs || krs.status !== "diajukan") throw new GagalAksi("Tidak ada pengajuan yang dapat ditarik.");
      await conn.execute("UPDATE krs SET status = 'draf' WHERE id = ?", [krs.id]);
      await hitungUlangTerisi(conn, await kelasKrs(conn, krs.id));
      await catatAudit(user.userId, "krs_tarik", `KRS #${krs.id}`, conn);
      return "Pengajuan ditarik. KRS kembali menjadi draf.";
    });
  });
}

/**
 * Dosen PA (atau Kaprodi untuk prodinya) menyetujui/menolak KRS, satu atau massal (SD-S2-10).
 * Setuju → event krs.disetujui ke E-Learning; tolak → kursi dilepas dan catatan dikirim ke mahasiswa.
 */
export async function prosesKrs(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("krs", "A");
  return jalankan(async () => {
    const ids = formData.getAll("krs_id").map(Number).filter((n) => Number.isInteger(n) && n > 0);
    const setuju = formData.get("keputusan") === "setuju";
    const catatan = teks(formData, "catatan", 255);
    if (ids.length === 0) throw new GagalAksi("Pilih minimal satu KRS.");
    if (!setuju && catatan.length < 5) throw new GagalAksi("Tulis catatan alasan penolakan (minimal 5 karakter).");

    return withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>(
        `SELECT k.id, k.status, k.tahun_akademik_id, m.id AS mahasiswa_id, m.user_id, m.nama, m.dosen_pa_id, p.kaprodi_id
           FROM krs k JOIN mahasiswa m ON m.id = k.mahasiswa_id JOIN prodi p ON p.id = m.prodi_id
          WHERE k.id IN (?) FOR UPDATE`,
        [ids],
      );
      if (rows.length !== ids.length) throw new GagalAksi("Ada KRS yang tidak ditemukan.");
      for (const k of rows) {
        const berhak =
          (user.role === "dosen" && k.dosen_pa_id === user.dosenId) || (user.role === "kaprodi" && k.kaprodi_id === user.dosenId);
        if (!berhak) throw new GagalAksi(`KRS ${k.nama} bukan mahasiswa bimbingan Anda.`);
        if (k.status !== "diajukan") throw new GagalAksi(`KRS ${k.nama} tidak sedang menunggu persetujuan.`);
      }
      for (const k of rows) {
        await conn.execute(
          "UPDATE krs SET status = ?, catatan_pa = ?, diproses_at = NOW(), diproses_oleh = ? WHERE id = ?",
          [setuju ? "disetujui" : "ditolak", catatan || null, user.userId, k.id],
        );
        const kelas = await kelasKrs(conn, k.id);
        if (!setuju) await hitungUlangTerisi(conn, kelas);
        else await catatEvent(conn, "krs.disetujui", { krs_id: k.id, mahasiswa_id: k.mahasiswa_id, kelas_id: kelas });
        await conn.execute("INSERT INTO notifikasi (user_id, judul, pesan, tipe, tautan) VALUES (?, ?, ?, ?, '/akademik/krs')", [
          k.user_id,
          setuju ? "KRS Disetujui" : "KRS Ditolak Dosen PA",
          setuju ? `KRS Anda telah disetujui${catatan ? `. Catatan: ${catatan}` : "."}` : `Catatan Dosen PA: ${catatan}. Perbaiki lalu ajukan kembali.`,
          setuju ? "info" : "peringatan",
        ]);
        await catatAudit(user.userId, setuju ? "krs_setuju" : "krs_tolak", `KRS #${k.id} ${k.nama}${catatan ? ` · ${catatan}` : ""}`, conn);
      }
      return `${rows.length} KRS ${setuju ? "disetujui" : "ditolak"}.`;
    });
  });
}

/** Kaprodi menyetujui/menolak usulan tambah/batal mahasiswa prodinya. Ditolak → KRS lama tetap berlaku. */
export async function prosesPerubahanKrs(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("krs", "A");
  return jalankan(async () => {
    const id = idDari(formData, "perubahan_id");
    const setuju = formData.get("keputusan") === "setuju";
    const catatan = teks(formData, "catatan", 255);
    if (!setuju && catatan.length < 5) throw new GagalAksi("Tulis catatan alasan penolakan (minimal 5 karakter).");

    return withTransaction(async (conn) => {
      const [[p]] = await conn.query<RowDataPacket[]>(
        `SELECT pr.status, k.id AS krs_id, m.id AS mahasiswa_id, m.user_id, m.nama, p.kaprodi_id
           FROM krs_perubahan pr JOIN krs k ON k.id = pr.krs_id JOIN mahasiswa m ON m.id = k.mahasiswa_id
           JOIN prodi p ON p.id = m.prodi_id
          WHERE pr.id = ? FOR UPDATE`,
        [id],
      );
      if (!p) throw new GagalAksi("Pengajuan tidak ditemukan.");
      if (user.role !== "kaprodi" || p.kaprodi_id !== user.dosenId) {
        throw new GagalAksi("Perubahan KRS hanya dapat diputuskan Kaprodi program studi mahasiswa.");
      }
      if (p.status !== "diajukan") throw new GagalAksi("Pengajuan ini sudah diproses atau ditarik.");

      const lama = await kelasKrs(conn, p.krs_id);
      const baru = await kelasPerubahan(conn, id);
      if (setuju) {
        const dibuang = lama.filter((k) => !baru.includes(k));
        if (dibuang.length) {
          // Menghapus baris KRS ikut menghapus nilainya, jadi kelas yang nilainya sudah diproses tidak boleh dibatalkan.
          const [[dinilai]] = await conn.query<RowDataPacket[]>(
            `SELECT COUNT(*) AS n FROM krs_detail kd JOIN nilai n ON n.krs_detail_id = kd.id
              WHERE kd.krs_id = ? AND kd.kelas_id IN (?) AND n.status <> 'draf'`,
            [p.krs_id, dibuang],
          );
          if (Number(dinilai.n) > 0) throw new GagalAksi("Ada mata kuliah yang akan dibatalkan tetapi nilainya sudah diproses.");
          await conn.query("DELETE FROM krs_detail WHERE krs_id = ? AND kelas_id IN (?)", [p.krs_id, dibuang]);
        }
        for (const k of baru) await conn.execute("INSERT IGNORE INTO krs_detail (krs_id, kelas_id) VALUES (?, ?)", [p.krs_id, k]);
        await catatEvent(conn, "krs.diubah", { krs_id: p.krs_id, mahasiswa_id: p.mahasiswa_id, kelas_id: [...new Set([...lama, ...baru])] });
      }
      await conn.execute(
        "UPDATE krs_perubahan SET status = ?, catatan = ?, diproses_at = NOW(), diproses_oleh = ? WHERE id = ?",
        [setuju ? "disetujui" : "ditolak", catatan || null, user.userId, id],
      );
      await hitungUlangTerisi(conn, [...lama, ...baru]);
      await conn.execute("INSERT INTO notifikasi (user_id, judul, pesan, tipe, tautan) VALUES (?, ?, ?, ?, '/akademik/krs')", [
        p.user_id,
        setuju ? "Perubahan KRS Disetujui" : "Perubahan KRS Ditolak Kaprodi",
        setuju
          ? `Perubahan KRS Anda telah disetujui Kaprodi${catatan ? `. Catatan: ${catatan}` : "."}`
          : `Catatan Kaprodi: ${catatan}. KRS sebelumnya tetap berlaku.`,
        setuju ? "info" : "peringatan",
      ]);
      await catatAudit(user.userId, setuju ? "krs_perubahan_setuju" : "krs_perubahan_tolak", `KRS #${p.krs_id} ${p.nama}${catatan ? ` · ${catatan}` : ""}`, conn, {
        lama: { kelas: lama },
        baru: { kelas: setuju ? baru : lama },
      });
      return `Perubahan KRS ${p.nama} ${setuju ? "disetujui" : "ditolak"}.`;
    });
  });
}

"use server";

import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { GagalAksi, idDari, jalankan, opsionalId, tanggal, teks, wajib, type AksiState } from "@/lib/aksi";
import { PERIODE } from "@/lib/akademik";
import { catatAudit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { catatEvent } from "@/lib/integrasi";
import { tanggalHariIniWib } from "@/lib/format";
import { requireIzin } from "@/lib/rbac";

// Tahun akademik & kalender (FR-AK-04), kelas & jadwal dengan deteksi bentrok (FR-AK-05).

/** Pengisian KRS dan tambah/batal tidak boleh bersamaan agar KRS yang disetujui benar-benar terkunci. */
function cekTumpangTindih(t: Record<string, string | null>) {
  const { krs_mulai: a, krs_selesai: b, perubahan_mulai: c, perubahan_selesai: d } = t;
  if (a && b && c && d && a.slice(0, 10) <= d.slice(0, 10) && c.slice(0, 10) <= b.slice(0, 10)) {
    throw new GagalAksi("Periode Pengisian KRS dan Tambah/Batal tidak boleh tumpang tindih.");
  }
}

/** BAAK membuka (mulai hari ini sampai tanggal yang dipilih) atau menutup periode KRS pada semester aktif. */
export async function aturPeriodeKrs(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("master", "U");
  return jalankan(async () => {
    const jenis = teks(formData, "jenis") === "perubahan" ? "perubahan" : "krs";
    const buka = formData.get("aksi") === "buka";
    const p = PERIODE[jenis];
    const hariIni = tanggalHariIniWib();
    return withTransaction(async (conn) => {
      const [[ta]] = await conn.query<RowDataPacket[]>("SELECT * FROM tahun_akademik WHERE aktif = 1 FOR UPDATE");
      if (!ta) throw new GagalAksi("Belum ada semester aktif.");
      let mulai: string;
      let selesai: string;
      if (buka) {
        const sampai = tanggal(formData, "sampai");
        if (!sampai || sampai < hariIni) throw new GagalAksi("Pilih tanggal penutupan, minimal hari ini.");
        [mulai, selesai] = [hariIni, sampai];
        cekTumpangTindih({ ...(ta as Record<string, string | null>), [p.mulai]: mulai, [p.selesai]: selesai });
      } else {
        const kemarin = new Date(Date.parse(hariIni) - 86_400_000).toISOString().slice(0, 10);
        const awal = String(ta[p.mulai] ?? kemarin).slice(0, 10);
        [mulai, selesai] = [awal < kemarin ? awal : kemarin, kemarin];
      }
      await conn.execute(`UPDATE tahun_akademik SET ${p.mulai} = ?, ${p.selesai} = ? WHERE id = ?`, [mulai, selesai, ta.id]);
      await catatAudit(user.userId, "akademik_periode_krs", `${ta.kode} · ${p.label} ${buka ? `dibuka s.d. ${selesai}` : "ditutup"}`, conn, {
        lama: { mulai: ta[p.mulai], selesai: ta[p.selesai] },
        baru: { mulai, selesai },
      });
      return `${p.label} ${buka ? "dibuka" : "ditutup"}.`;
    });
  });
}

export async function simpanTahunAkademik(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const id = Number(formData.get("id")) || null;
  const user = await requireIzin("master", id ? "U" : "C");
  return jalankan(async () => {
    const tahun = wajib(formData, "tahun", "Tahun", 9);
    if (!/^\d{4}\/\d{4}$/.test(tahun) || Number(tahun.slice(5)) !== Number(tahun.slice(0, 4)) + 1) {
      throw new GagalAksi("Tahun harus berformat 2026/2027.");
    }
    const periode = teks(formData, "periode") === "Genap" ? "Genap" : "Ganjil";
    const kode = `${tahun.slice(0, 4)}${periode === "Ganjil" ? 1 : 2}`;
    const tgl: Record<string, string | null> = {};
    for (const p of Object.values(PERIODE)) {
      tgl[p.mulai] = tanggal(formData, p.mulai);
      tgl[p.selesai] = tanggal(formData, p.selesai);
      const a = tgl[p.mulai];
      const b = tgl[p.selesai];
      if (Boolean(a) !== Boolean(b)) throw new GagalAksi(`Periode ${p.label}: isi tanggal mulai dan selesai.`);
      if (a && b && a > b) throw new GagalAksi(`Periode ${p.label}: tanggal mulai melewati tanggal selesai.`);
    }
    cekTumpangTindih(tgl);
    return withTransaction(async (conn) => {
      const kolom = ["kode", "tahun", "periode", ...Object.keys(tgl)];
      const nilai = [kode, tahun, periode, ...Object.values(tgl)];
      if (id) {
        const [[lama]] = await conn.query<RowDataPacket[]>("SELECT * FROM tahun_akademik WHERE id = ?", [id]);
        if (!lama) throw new GagalAksi("Tahun akademik tidak ditemukan.");
        await conn.execute(`UPDATE tahun_akademik SET ${kolom.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`, [...nilai, id]);
        await catatAudit(user.userId, "akademik_ta_ubah", `${kode}`, conn, { lama, baru: Object.fromEntries(kolom.map((k, i) => [k, nilai[i]])) });
        return "Tahun akademik diperbarui.";
      }
      await conn.execute(`INSERT INTO tahun_akademik (${kolom.join(", ")}) VALUES (${kolom.map(() => "?").join(", ")})`, nilai);
      await catatAudit(user.userId, "akademik_ta_tambah", kode, conn);
      return `Tahun akademik ${periode} ${tahun} ditambahkan.`;
    });
  });
}

/** Hanya satu semester aktif (FR-AK-04). */
export async function aktifkanTahunAkademik(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("master", "U");
  return jalankan(async () => {
    const id = idDari(formData);
    return withTransaction(async (conn) => {
      const [[ta]] = await conn.query<RowDataPacket[]>("SELECT kode FROM tahun_akademik WHERE id = ?", [id]);
      if (!ta) throw new GagalAksi("Tahun akademik tidak ditemukan.");
      await conn.query("UPDATE tahun_akademik SET aktif = (id = ?)", [id]);
      await catatAudit(user.userId, "akademik_ta_aktif", ta.kode, conn);
      return `Semester ${ta.kode} kini menjadi semester aktif.`;
    });
  });
}

export async function tambahAgenda(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("master", "U");
  return jalankan(async () => {
    const ta = idDari(formData, "tahun_akademik_id");
    const judul = wajib(formData, "judul", "Judul kegiatan", 120);
    const mulai = tanggal(formData, "mulai");
    const selesai = tanggal(formData, "selesai") ?? mulai;
    if (!mulai || !selesai) throw new GagalAksi("Tanggal mulai wajib diisi.");
    if (mulai > selesai) throw new GagalAksi("Tanggal mulai melewati tanggal selesai.");
    const jenis = ["kegiatan", "libur", "ujian", "administrasi"].includes(teks(formData, "jenis")) ? teks(formData, "jenis") : "kegiatan";
    return withTransaction(async (conn) => {
      await conn.execute("INSERT INTO agenda_akademik (tahun_akademik_id, judul, mulai, selesai, jenis) VALUES (?, ?, ?, ?, ?)", [
        ta,
        judul,
        mulai,
        selesai,
        jenis,
      ]);
      await catatAudit(user.userId, "akademik_agenda", `+ ${judul}`, conn);
      return "Agenda ditambahkan ke kalender.";
    });
  });
}

export async function hapusAgenda(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("master", "U");
  return jalankan(async () => {
    const id = idDari(formData);
    return withTransaction(async (conn) => {
      await conn.execute("DELETE FROM agenda_akademik WHERE id = ?", [id]);
      await catatAudit(user.userId, "akademik_agenda", `- agenda #${id}`, conn);
      return "Agenda dihapus.";
    });
  });
}

type SlotJadwal = { hari: number; mulai: string; selesai: string; ruang: number | null };

const NAMA_HARI = ["", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];

function bacaJadwal(formData: FormData): SlotJadwal[] {
  const hari = formData.getAll("hari").map(Number);
  const mulai = formData.getAll("jam_mulai").map(String);
  const selesai = formData.getAll("jam_selesai").map(String);
  const ruang = formData.getAll("ruang_id").map((r) => Number(r) || null);
  const slot: SlotJadwal[] = [];
  hari.forEach((h, i) => {
    if (!h && !mulai[i] && !selesai[i]) return;
    if (!(h >= 1 && h <= 7)) throw new GagalAksi("Pilih hari untuk setiap baris jadwal.");
    if (!/^\d{2}:\d{2}$/.test(mulai[i]) || !/^\d{2}:\d{2}$/.test(selesai[i])) throw new GagalAksi("Isi jam mulai dan selesai.");
    if (mulai[i] >= selesai[i]) throw new GagalAksi("Jam selesai harus setelah jam mulai.");
    slot.push({ hari: h, mulai: mulai[i], selesai: selesai[i], ruang: ruang[i] });
  });
  // Bentrok antarbaris jadwal kelas itu sendiri.
  slot.forEach((a, i) =>
    slot.slice(i + 1).forEach((b) => {
      if (a.hari === b.hari && a.mulai < b.selesai && b.mulai < a.selesai) throw new GagalAksi("Dua baris jadwal kelas ini saling tumpang tindih.");
    }),
  );
  return slot;
}

/** Menolak jadwal yang bentrok ruang atau dosen dengan kelas lain pada tahun akademik yang sama (SD-S2-08). */
async function cekBentrok(conn: PoolConnection, taId: number, kelasId: number | null, dosenId: number | null, slot: SlotJadwal[]) {
  for (const s of slot) {
    const [rows] = await conn.query<RowDataPacket[]>(
      `SELECT j.ruang_id, kl.dosen_id, mk.kode, kl.nama AS kelas, r.nama AS ruang, d.nama AS dosen,
              TIME_FORMAT(j.jam_mulai, '%H:%i') AS mulai, TIME_FORMAT(j.jam_selesai, '%H:%i') AS selesai
         FROM jadwal_kelas j
         JOIN kelas kl ON kl.id = j.kelas_id
         JOIN mata_kuliah mk ON mk.id = kl.mk_id
         LEFT JOIN ruang r ON r.id = j.ruang_id
         LEFT JOIN dosen d ON d.id = kl.dosen_id
        WHERE kl.tahun_akademik_id = ? AND kl.id <> ? AND j.hari = ? AND j.jam_mulai < ? AND ? < j.jam_selesai
          AND ((? IS NOT NULL AND j.ruang_id = ?) OR (? IS NOT NULL AND kl.dosen_id = ?))`,
      [taId, kelasId ?? 0, s.hari, s.selesai, s.mulai, s.ruang, s.ruang, dosenId, dosenId],
    );
    const b = rows[0];
    if (b) {
      const apa = s.ruang && b.ruang_id === s.ruang ? `ruang ${b.ruang}` : `dosen ${b.dosen}`;
      throw new GagalAksi(
        `Bentrok ${apa}: ${NAMA_HARI[s.hari]} ${s.mulai}–${s.selesai} bertabrakan dengan ${b.kode} kelas ${b.kelas} (${b.mulai}–${b.selesai}).`,
      );
    }
  }
}

export async function simpanKelas(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const id = Number(formData.get("id")) || null;
  const user = await requireIzin("jadwal", id ? "U" : "C");
  return jalankan(async () => {
    const taId = idDari(formData, "tahun_akademik_id");
    const mkId = idDari(formData, "mk_id");
    const nama = wajib(formData, "nama", "Nama kelas", 10).toUpperCase();
    const dosenId = opsionalId(formData, "dosen_id");
    const kuota = Number(formData.get("kuota"));
    if (!Number.isInteger(kuota) || kuota < 1 || kuota > 500) throw new GagalAksi("Kuota harus 1–500.");
    const slot = bacaJadwal(formData);

    return withTransaction(async (conn) => {
      let kelasId = id;
      if (id) {
        const [[lama]] = await conn.query<RowDataPacket[]>("SELECT * FROM kelas WHERE id = ? FOR UPDATE", [id]);
        if (!lama) throw new GagalAksi("Kelas tidak ditemukan.");
        if (kuota < lama.terisi) throw new GagalAksi(`Kuota tidak boleh kurang dari kursi terisi (${lama.terisi}).`);
        await cekBentrok(conn, taId, id, dosenId, slot);
        await conn.execute("UPDATE kelas SET mk_id = ?, nama = ?, dosen_id = ?, kuota = ? WHERE id = ?", [mkId, nama, dosenId, kuota, id]);
        await conn.execute("DELETE FROM jadwal_kelas WHERE kelas_id = ?", [id]);
        await catatAudit(user.userId, "akademik_kelas_ubah", `kelas #${id}`, conn, { lama, baru: { mkId, nama, dosenId, kuota, slot } });
        if (lama.dipublikasi) await catatEvent(conn, "kelas.dipublikasi", { kelas_id: id });
      } else {
        await cekBentrok(conn, taId, null, dosenId, slot);
        const [hasil] = await conn.execute<ResultSetHeader>(
          "INSERT INTO kelas (tahun_akademik_id, mk_id, nama, dosen_id, kuota) VALUES (?, ?, ?, ?, ?)",
          [taId, mkId, nama, dosenId, kuota],
        );
        kelasId = hasil.insertId;
        await catatAudit(user.userId, "akademik_kelas_tambah", `kelas #${kelasId}`, conn, { baru: { taId, mkId, nama, dosenId, kuota, slot } });
      }
      for (const s of slot) {
        await conn.execute("INSERT INTO jadwal_kelas (kelas_id, hari, jam_mulai, jam_selesai, ruang_id) VALUES (?, ?, ?, ?, ?)", [
          kelasId,
          s.hari,
          s.mulai,
          s.selesai,
          s.ruang,
        ]);
      }
      return id ? "Kelas diperbarui." : `Kelas ${nama} ditambahkan. Publikasikan agar tampil di KRS.`;
    });
  });
}

export async function hapusKelas(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("jadwal", "D");
  return jalankan(async () => {
    const id = idDari(formData);
    return withTransaction(async (conn) => {
      const [[kelas]] = await conn.query<RowDataPacket[]>(
        `SELECT kl.*, (SELECT COUNT(*) FROM krs_detail kd WHERE kd.kelas_id = kl.id)
                     + (SELECT COUNT(*) FROM krs_perubahan_detail pd WHERE pd.kelas_id = kl.id) AS peserta
           FROM kelas kl WHERE kl.id = ? FOR UPDATE`,
        [id],
      );
      if (!kelas) throw new GagalAksi("Kelas tidak ditemukan.");
      if (Number(kelas.peserta) > 0) throw new GagalAksi("Kelas sudah diambil mahasiswa di KRS sehingga tidak dapat dihapus.");
      await conn.execute("DELETE FROM kelas WHERE id = ?", [id]);
      await catatAudit(user.userId, "akademik_kelas_hapus", `kelas #${id}`, conn, { lama: kelas });
      return "Kelas dihapus.";
    });
  });
}

/** Kelas terpublikasi tampil di penawaran KRS dan dikirim ke E-Learning (event kelas.dipublikasi). */
export async function publikasiKelas(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("jadwal", "U");
  return jalankan(async () => {
    const ids = formData.getAll("id").map(Number).filter((n) => Number.isInteger(n) && n > 0);
    const publik = formData.get("dipublikasi") === "1" ? 1 : 0;
    if (ids.length === 0) throw new GagalAksi("Tidak ada kelas yang dipilih.");
    return withTransaction(async (conn) => {
      if (!publik) {
        const [[dipakai]] = await conn.query<RowDataPacket[]>(
          `SELECT (SELECT COUNT(*) FROM krs_detail WHERE kelas_id IN (?))
                + (SELECT COUNT(*) FROM krs_perubahan_detail pd JOIN krs_perubahan p ON p.id = pd.perubahan_id
                    WHERE p.status = 'diajukan' AND pd.kelas_id IN (?)) AS n`,
          [ids, ids],
        );
        if (Number(dipakai.n) > 0) throw new GagalAksi("Kelas yang sudah diambil di KRS tidak dapat ditarik dari publikasi.");
      }
      const [hasil] = await conn.query<ResultSetHeader>("UPDATE kelas SET dipublikasi = ? WHERE id IN (?)", [publik, ids]);
      if (publik) for (const id of ids) await catatEvent(conn, "kelas.dipublikasi", { kelas_id: id });
      await catatAudit(user.userId, "akademik_kelas_publikasi", `${hasil.affectedRows} kelas → ${publik ? "publik" : "draf"}`, conn);
      return `${hasil.affectedRows} kelas ${publik ? "dipublikasikan" : "ditarik dari publikasi"}.`;
    });
  });
}

"use server";

import type { RowDataPacket } from "mysql2/promise";
import { GagalAksi, idDari, jalankan, teks, wajib, type AksiState } from "@/lib/aksi";
import { catatAudit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { kirimNotifikasi } from "@/lib/notifikasi";
import { requireIzin } from "@/lib/rbac";
import { isiTemplate, nomorSurat } from "@/lib/surat";

/** FR-LAY-06: mahasiswa mengajukan surat. */
export async function ajukanSurat(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("surat", "C");
  return jalankan(async () => {
    if (!user.mahasiswaId) throw new GagalAksi("Hanya mahasiswa yang dapat mengajukan surat.");
    const jenis = idDari(formData, "jenis_surat_id");
    const keperluan = teks(formData, "keperluan", 255);
    return withTransaction(async (conn) => {
      const [[js]] = await conn.query<RowDataPacket[]>("SELECT nama, perlu_keperluan FROM jenis_surat WHERE id = ? AND aktif = 1", [jenis]);
      if (!js) throw new GagalAksi("Jenis surat tidak tersedia.");
      if (js.perlu_keperluan && keperluan.length < 5) throw new GagalAksi("Tuliskan keperluan surat.");
      const [[m]] = await conn.query<RowDataPacket[]>("SELECT status_akademik FROM mahasiswa WHERE id = ?", [user.mahasiswaId]);
      if (m?.status_akademik !== "aktif" && /aktif/i.test(js.nama)) throw new GagalAksi("Surat aktif kuliah hanya untuk mahasiswa berstatus aktif.");
      await conn.execute("INSERT INTO pengajuan_surat (mahasiswa_id, jenis_surat_id, keperluan) VALUES (?, ?, ?)", [user.mahasiswaId, jenis, keperluan || null]);
      await catatAudit(user.userId, "surat_ajukan", js.nama, conn);
      return `Pengajuan ${js.nama} terkirim. Pantau statusnya di bawah.`;
    });
  });
}

/** FR-LAY-07: BAAK memproses, menerbitkan (nomor + isi final dibekukan), atau menolak pengajuan. */
export async function prosesSurat(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("surat", "A");
  return jalankan(async () => {
    const id = idDari(formData);
    const aksi = teks(formData, "aksi");
    const catatan = teks(formData, "catatan", 255);
    return withTransaction(async (conn) => {
      const [[s]] = await conn.query<RowDataPacket[]>(
        `SELECT ps.status, js.nama, m.user_id FROM pengajuan_surat ps JOIN jenis_surat js ON js.id = ps.jenis_surat_id
           JOIN mahasiswa m ON m.id = ps.mahasiswa_id WHERE ps.id = ? FOR UPDATE`,
        [id],
      );
      if (!s || s.status === "selesai" || s.status === "ditolak") throw new GagalAksi("Pengajuan sudah selesai diproses.");
      if (aksi === "proses") {
        await conn.execute("UPDATE pengajuan_surat SET status = 'diproses', diproses_oleh = ? WHERE id = ?", [user.userId, id]);
        await kirimNotifikasi(conn, { userId: s.user_id, judul: `${s.nama} Diproses`, pesan: "Pengajuan surat Anda sedang diproses BAAK.", tautan: "/layanan/surat" });
        return "Status diubah menjadi diproses.";
      }
      if (aksi === "tolak") {
        if (catatan.length < 5) throw new GagalAksi("Tulis alasan penolakan.");
        await conn.execute("UPDATE pengajuan_surat SET status = 'ditolak', catatan = ?, diproses_oleh = ?, selesai_at = NOW() WHERE id = ?", [catatan, user.userId, id]);
        await kirimNotifikasi(conn, { userId: s.user_id, judul: `${s.nama} Ditolak`, pesan: `Alasan: ${catatan}`, tipe: "peringatan", tautan: "/layanan/surat" });
        await catatAudit(user.userId, "surat_tolak", `#${id} · ${catatan}`, conn);
        return "Pengajuan ditolak.";
      }
      const { kode, isi } = await isiTemplate(conn, id);
      const nomor = await nomorSurat(conn, kode);
      await conn.execute(
        "UPDATE pengajuan_surat SET status = 'selesai', nomor_surat = ?, isi_final = ?, catatan = ?, diproses_oleh = ?, selesai_at = NOW() WHERE id = ?",
        [nomor, isi, catatan || null, user.userId, id],
      );
      await kirimNotifikasi(conn, { userId: s.user_id, judul: `${s.nama} Terbit`, pesan: `Nomor ${nomor}. Surat dapat diunduh.`, tautan: "/layanan/surat", kanal: ["email"] });
      await catatAudit(user.userId, "surat_terbit", `${nomor}`, conn);
      return `Surat terbit dengan nomor ${nomor}.`;
    });
  });
}

/** FR-LAY-06: BAAK mengatur jenis surat dan templatenya. */
export async function simpanJenisSurat(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const id = Number(formData.get("id")) || null;
  const user = await requireIzin("surat", "U");
  return jalankan(async () => {
    const kode = wajib(formData, "kode", "Kode", 20).toUpperCase();
    const nama = wajib(formData, "nama", "Nama surat", 120);
    const template = wajib(formData, "template", "Template", 10000);
    const perlu = formData.get("perlu_keperluan") === "1" ? 1 : 0;
    const aktif = formData.get("aktif") === "0" ? 0 : 1;
    return withTransaction(async (conn) => {
      if (id) await conn.execute("UPDATE jenis_surat SET kode = ?, nama = ?, template = ?, perlu_keperluan = ?, aktif = ? WHERE id = ?", [kode, nama, template, perlu, aktif, id]);
      else await conn.execute("INSERT INTO jenis_surat (kode, nama, template, perlu_keperluan) VALUES (?, ?, ?, ?)", [kode, nama, template, perlu]);
      await catatAudit(user.userId, "surat_jenis", `${kode} ${nama}`, conn);
      return id ? "Jenis surat diperbarui." : "Jenis surat ditambahkan.";
    });
  });
}

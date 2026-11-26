"use server";

import type { RowDataPacket } from "mysql2/promise";
import { GagalAksi, idDari, jalankan, teks, type AksiState } from "@/lib/aksi";
import { catatAudit } from "@/lib/audit";
import { hapusBukti, simpanBukti } from "@/lib/bukti-bayar";
import { withTransaction } from "@/lib/db";
import { kirimNotifikasi } from "@/lib/notifikasi";
import { KOLOM_IDENTITAS } from "@/lib/profil";
import { requireIzin } from "@/lib/rbac";


/** FR-POR-11: mahasiswa mengubah data kontak dan foto profil secara langsung. */
export async function ubahKontak(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("profil", "U");
  if (!user.mahasiswaId) throw new Error("Bukan akun mahasiswa.");
  const foto = formData.get("foto");
  const disimpan = foto instanceof File && foto.size > 0 ? await simpanBukti(foto, 1) : null;
  if (typeof disimpan === "string") return { error: `Foto: ${disimpan}` };
  if (disimpan && disimpan.tipe === "application/pdf") {
    await hapusBukti(disimpan.berkas);
    return { error: "Foto harus berupa gambar JPG atau PNG." };
  }
  const hasil = await jalankan(async () => {
    const hp = teks(formData, "no_hp", 20);
    if (hp && !/^[+\d][\d\s-]{8,19}$/.test(hp)) throw new GagalAksi("Nomor HP tidak valid.");
    const domisili = teks(formData, "alamat_domisili", 255);
    return withTransaction(async (conn) => {
      const [[lama]] = await conn.query<RowDataPacket[]>("SELECT no_hp, alamat_domisili, foto FROM mahasiswa WHERE id = ? FOR UPDATE", [user.mahasiswaId]);
      await conn.execute("UPDATE mahasiswa SET no_hp = ?, alamat_domisili = ? WHERE id = ?", [hp || null, domisili || null, user.mahasiswaId]);
      if (disimpan) {
        await conn.execute("UPDATE mahasiswa SET foto = ?, foto_berkas = ? WHERE id = ?", [`/api/foto/${user.mahasiswaId}?v=${Date.now()}`, disimpan.berkas, user.mahasiswaId]);
      }
      await catatAudit(user.userId, "profil_kontak", disimpan ? "kontak & foto" : "kontak", conn, { lama, baru: { no_hp: hp, alamat_domisili: domisili } });
      return "Data kontak disimpan.";
    });
  });
  if (hasil.error && disimpan) await hapusBukti(disimpan.berkas);
  return hasil;
}

/** FR-POR-11: perubahan data identitas diajukan ke BAAK beserta dokumen pendukung. */
export async function ajukanPerubahanData(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("profil", "U");
  if (!user.mahasiswaId) throw new Error("Bukan akun mahasiswa.");
  const dok = formData.get("dokumen");
  const disimpan = dok instanceof File && dok.size > 0 ? await simpanBukti(dok, 2) : null;
  if (typeof disimpan === "string") return { error: `Dokumen: ${disimpan}` };
  const hasil = await jalankan(async () => {
    const alasan = teks(formData, "alasan", 255);
    if (alasan.length < 10) throw new GagalAksi("Jelaskan alasan perubahan (minimal 10 karakter).");
    return withTransaction(async (conn) => {
      const [[m]] = await conn.query<RowDataPacket[]>(
        `SELECT ${Object.keys(KOLOM_IDENTITAS).join(", ")}, DATE_FORMAT(tanggal_lahir, '%Y-%m-%d') AS tanggal_lahir FROM mahasiswa WHERE id = ?`,
        [user.mahasiswaId],
      );
      const baru: Record<string, string> = {};
      const lama: Record<string, string | null> = {};
      for (const k of Object.keys(KOLOM_IDENTITAS)) {
        const v = teks(formData, k, 255);
        if (v && v !== (m[k] ?? "")) {
          if (k === "tanggal_lahir" && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new GagalAksi("Tanggal lahir tidak valid.");
          if (k === "jenis_kelamin" && !["L", "P"].includes(v)) throw new GagalAksi("Jenis kelamin L atau P.");
          baru[k] = v;
          lama[k] = m[k] ?? null;
        }
      }
      if (Object.keys(baru).length === 0) throw new GagalAksi("Tidak ada data yang berubah.");
      const [[menunggu]] = await conn.query<RowDataPacket[]>("SELECT id FROM pengajuan_perubahan_data WHERE mahasiswa_id = ? AND status = 'diajukan'", [user.mahasiswaId]);
      if (menunggu) throw new GagalAksi("Masih ada pengajuan perubahan data yang sedang diverifikasi.");
      await conn.execute(
        "INSERT INTO pengajuan_perubahan_data (mahasiswa_id, data_baru, data_lama, alasan, berkas, berkas_tipe, berkas_nama_asli) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [user.mahasiswaId, JSON.stringify(baru), JSON.stringify(lama), alasan, disimpan?.berkas ?? null, disimpan?.tipe ?? null, disimpan?.namaAsli ?? null],
      );
      await catatAudit(user.userId, "profil_ajukan_perubahan", Object.keys(baru).join(", "), conn);
      return "Pengajuan perubahan data terkirim ke BAAK.";
    });
  });
  if (hasil.error && disimpan) await hapusBukti(disimpan.berkas);
  return hasil;
}

/** BAAK menyetujui (data diterapkan) atau menolak pengajuan perubahan identitas. */
export async function prosesPerubahanData(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("master", "U");
  return jalankan(async () => {
    const id = idDari(formData);
    const setuju = formData.get("keputusan") === "setuju";
    const catatan = teks(formData, "catatan", 255);
    if (!setuju && catatan.length < 5) throw new GagalAksi("Tulis alasan penolakan.");
    return withTransaction(async (conn) => {
      const [[p]] = await conn.query<RowDataPacket[]>(
        "SELECT p.*, m.user_id FROM pengajuan_perubahan_data p JOIN mahasiswa m ON m.id = p.mahasiswa_id WHERE p.id = ? FOR UPDATE",
        [id],
      );
      if (!p || p.status !== "diajukan") throw new GagalAksi("Pengajuan tidak ditemukan atau sudah diproses.");
      if (setuju) {
        const baru = JSON.parse(p.data_baru) as Record<string, string>;
        const kolom = Object.keys(baru).filter((k) => k in KOLOM_IDENTITAS);
        await conn.execute(`UPDATE mahasiswa SET ${kolom.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`, [...kolom.map((k) => baru[k]), p.mahasiswa_id]);
        if (baru.nama) await conn.execute("UPDATE users SET nama = ? WHERE id = ?", [baru.nama, p.user_id]);
      }
      await conn.execute("UPDATE pengajuan_perubahan_data SET status = ?, catatan = ?, diproses_oleh = ?, diproses_at = NOW() WHERE id = ?", [
        setuju ? "disetujui" : "ditolak",
        catatan || null,
        user.userId,
        id,
      ]);
      await kirimNotifikasi(conn, {
        userId: p.user_id,
        judul: `Perubahan Data ${setuju ? "Disetujui" : "Ditolak"}`,
        pesan: setuju ? "Data identitas Anda telah diperbarui." : `Alasan: ${catatan}`,
        tipe: setuju ? "info" : "peringatan",
        tautan: "/biodata",
      });
      await catatAudit(user.userId, setuju ? "profil_perubahan_setuju" : "profil_perubahan_tolak", `pengajuan #${id}`, conn, {
        lama: JSON.parse(p.data_lama),
        baru: setuju ? JSON.parse(p.data_baru) : undefined,
      });
      return setuju ? "Perubahan data diterapkan." : "Pengajuan ditolak.";
    });
  });
}

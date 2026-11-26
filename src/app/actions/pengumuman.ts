"use server";

import type { RowDataPacket } from "mysql2/promise";
import { GagalAksi, idDari, jalankan, opsionalId, teks, wajib, type AksiState } from "@/lib/aksi";
import { catatAudit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { requireIzin } from "@/lib/rbac";

/** FR-LAY-03: pengumuman dengan kategori, target audiens (role/prodi/angkatan), lampiran, dan jadwal tayang. */
export async function simpanPengumuman(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const id = Number(formData.get("id")) || null;
  const user = await requireIzin("pengumuman", id ? "U" : "C");
  return jalankan(async () => {
    const judul = wajib(formData, "judul", "Judul", 160);
    const ringkasan = wajib(formData, "ringkasan", "Ringkasan", 255);
    const isi = wajib(formData, "isi", "Isi pengumuman", 20000);
    const kategori = idDari(formData, "kategori_id");
    const target = teks(formData, "target");
    if (!["semua", "mahasiswa", "dosen", "staf"].includes(target)) throw new GagalAksi("Pilih target audiens.");
    const prodi = opsionalId(formData, "target_prodi_id");
    const angkatanTeks = teks(formData, "target_angkatan", 4);
    const angkatan = angkatanTeks ? Number(angkatanTeks) : null;
    if (angkatan !== null && !(angkatan >= 2000 && angkatan <= 2100)) throw new GagalAksi("Angkatan tidak valid.");
    if ((prodi || angkatan) && target !== "mahasiswa") throw new GagalAksi("Target prodi/angkatan hanya untuk audiens Mahasiswa.");
    const lampiran = teks(formData, "lampiran", 255) || null;
    if (lampiran && !/^https?:\/\//.test(lampiran) && !lampiran.startsWith("/")) throw new GagalAksi("Lampiran harus berupa URL (https://…).");
    const tayang = teks(formData, "published_at", 16).replace("T", " ") || null;
    const acara = teks(formData, "tanggal_acara", 16).replace("T", " ") || null;
    const penulis = wajib(formData, "penulis", "Penulis/unit", 80);

    const data = { judul, ringkasan, isi, kategori_id: kategori, target, target_prodi_id: prodi, target_angkatan: angkatan, lampiran, tanggal_acara: acara, penulis };
    return withTransaction(async (conn) => {
      const kolom = Object.keys(data);
      const nilai = Object.values(data);
      if (id) {
        const [[lama]] = await conn.query<RowDataPacket[]>("SELECT * FROM pengumuman WHERE id = ?", [id]);
        if (!lama) throw new GagalAksi("Pengumuman tidak ditemukan.");
        await conn.execute(
          `UPDATE pengumuman SET ${kolom.map((k) => `${k} = ?`).join(", ")}, published_at = COALESCE(?, published_at) WHERE id = ?`,
          [...nilai, tayang, id],
        );
        await catatAudit(user.userId, "pengumuman_ubah", judul, conn, { lama, baru: data });
        return "Pengumuman diperbarui.";
      }
      await conn.execute(
        `INSERT INTO pengumuman (${kolom.join(", ")}, published_at, dibuat_oleh) VALUES (${kolom.map(() => "?").join(", ")}, COALESCE(?, NOW()), ?)`,
        [...nilai, tayang, user.userId],
      );
      await catatAudit(user.userId, "pengumuman_tambah", judul, conn);
      return tayang ? "Pengumuman dijadwalkan tayang." : "Pengumuman diterbitkan.";
    });
  });
}

export async function hapusPengumuman(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("pengumuman", "D");
  return jalankan(async () => {
    const id = idDari(formData);
    return withTransaction(async (conn) => {
      const [[lama]] = await conn.query<RowDataPacket[]>("SELECT * FROM pengumuman WHERE id = ?", [id]);
      if (!lama) throw new GagalAksi("Pengumuman tidak ditemukan.");
      await conn.execute("DELETE FROM pengumuman WHERE id = ?", [id]);
      await catatAudit(user.userId, "pengumuman_hapus", lama.judul, conn, { lama });
      return "Pengumuman dihapus.";
    });
  });
}

import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

// Berkas bukti transfer disimpan di luar folder public dan hanya dapat diunduh lewat
// /api/bukti-bayar/[id] yang memeriksa hak akses (pemilik tagihan atau Admin Keuangan).
const FOLDER = path.resolve(/*turbopackIgnore: true*/ process.env.BUKTI_BAYAR_DIR ?? "storage/bukti-bayar");

const TIPE = [
  { mime: "image/jpeg", ext: "jpg", cocok: (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    mime: "image/png",
    ext: "png",
    cocok: (b: Buffer) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  { mime: "application/pdf", ext: "pdf", cocok: (b: Buffer) => b.subarray(0, 5).toString("latin1") === "%PDF-" },
] as const;

export const TIPE_BUKTI_DITERIMA = TIPE.map((t) => t.mime).join(",");

export type BerkasTersimpan = { berkas: string; tipe: string; namaAsli: string };

/**
 * Memvalidasi lalu menyimpan berkas bukti. Tipe ditentukan dari isi berkas (magic bytes),
 * bukan dari nama atau tipe yang dikirim browser. Mengembalikan pesan kesalahan bila tidak valid.
 */
export async function simpanBukti(file: File, maksMb: number): Promise<BerkasTersimpan | string> {
  if (file.size === 0) return "Unggah bukti transfer (JPG, PNG, atau PDF).";
  if (file.size > maksMb * 1024 * 1024) return `Ukuran bukti transfer maksimal ${maksMb} MB.`;

  const isi = Buffer.from(await file.arrayBuffer());
  const tipe = TIPE.find((t) => t.cocok(isi));
  if (!tipe) return "Bukti transfer harus berupa gambar JPG/PNG atau PDF.";

  const berkas = `${randomUUID()}.${tipe.ext}`;
  await mkdir(FOLDER, { recursive: true });
  await writeFile(path.join(/*turbopackIgnore: true*/ FOLDER, berkas), isi, { flag: "wx" });
  return { berkas, tipe: tipe.mime, namaAsli: (file.name || berkas).slice(0, 160) };
}

/** Nama berkas di database selalu "<uuid>.<ext>"; selain itu ditolak agar tidak bisa keluar folder. */
function lokasi(berkas: string) {
  if (!/^[0-9a-f-]{36}\.(jpg|png|pdf)$/.test(berkas)) throw new Error("Nama berkas bukti tidak valid.");
  return path.join(/*turbopackIgnore: true*/ FOLDER, berkas);
}

export function bacaBukti(berkas: string) {
  return readFile(lokasi(berkas));
}

/** Menghapus berkas yang terlanjur tersimpan bila penyimpanan ke database gagal. */
export async function hapusBukti(berkas: string) {
  await unlink(lokasi(berkas)).catch(() => {});
}

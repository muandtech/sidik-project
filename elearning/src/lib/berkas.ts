import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

// Penyimpanan berkas materi/tugas di luar public; diakses lewat route berautentikasi (NFR-14).

const FOLDER = path.resolve(/*turbopackIgnore: true*/ process.env.ELEARNING_STORAGE_DIR ?? "storage");

/** Tanda tangan isi berkas berbahaya yang tidak boleh diunggah walau ekstensinya diizinkan. */
function berbahaya(isi: Buffer) {
  const awal = isi.subarray(0, 4).toString("latin1");
  return awal.startsWith("MZ") || awal === "\x7fELF" || /^#!/.test(awal);
}

export async function simpanBerkas(file: File, opsi: { ekstensi: string[]; maksMb: number }) {
  if (file.size === 0) return "Berkas kosong.";
  if (file.size > opsi.maksMb * 1024 * 1024) return `Ukuran berkas maksimal ${opsi.maksMb} MB.`;
  const ext = (file.name.split(".").pop() ?? "").toLowerCase();
  if (!opsi.ekstensi.includes(ext)) return `Tipe berkas harus: ${opsi.ekstensi.join(", ")}.`;
  const isi = Buffer.from(await file.arrayBuffer());
  if (berbahaya(isi)) return "Berkas ditolak karena terdeteksi sebagai program/skrip.";
  const nama = `${randomUUID()}.${ext}`;
  await mkdir(FOLDER, { recursive: true });
  await writeFile(path.join(/*turbopackIgnore: true*/ FOLDER, nama), isi, { flag: "wx" });
  return { berkas: nama, nama: file.name.slice(0, 160), tipe: file.type || "application/octet-stream", ukuranKb: Math.ceil(file.size / 1024) };
}

export function bacaBerkas(nama: string) {
  if (!/^[0-9a-f-]{36}\.[a-z0-9]{1,6}$/.test(nama)) throw new Error("Nama berkas tidak valid");
  return readFile(path.join(/*turbopackIgnore: true*/ FOLDER, nama));
}

export function responsBerkas(isi: Buffer, nama: string, tipe: string) {
  const inline = /^(application\/pdf|image\/(png|jpeg|gif|webp)|video\/mp4)$/.test(tipe);
  return new Response(new Uint8Array(isi), {
    headers: {
      "Content-Type": inline ? tipe : "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(nama)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

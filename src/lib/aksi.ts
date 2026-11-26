import "server-only";
import { refresh } from "next/cache";

// Pola bersama untuk server action form staf: pesan kesalahan yang aman ditampilkan, lalu refresh halaman.

export type AksiState = { error?: string; sukses?: string; /** Penanda unik tiap sukses agar form di-reset. */ n?: number };

/** Kesalahan validasi/bisnis yang pesannya aman ditampilkan ke pengguna. */
export class GagalAksi extends Error {}

export async function jalankan(aksi: () => Promise<string>): Promise<AksiState> {
  try {
    const sukses = await aksi();
    refresh();
    return { sukses, n: Date.now() };
  } catch (error) {
    if (error instanceof GagalAksi) return { error: error.message };
    // Pelanggaran UNIQUE dari MySQL → pesan ramah.
    if (error && typeof error === "object" && "code" in error && error.code === "ER_DUP_ENTRY") {
      return { error: "Data dengan kode/nama yang sama sudah ada." };
    }
    throw error;
  }
}

export function teks(formData: FormData, key: string, maks = 255) {
  return String(formData.get(key) ?? "").trim().slice(0, maks);
}

export function wajib(formData: FormData, key: string, label: string, maks = 255) {
  const nilai = teks(formData, key, maks);
  if (!nilai) throw new GagalAksi(`${label} wajib diisi.`);
  return nilai;
}

export function angka(formData: FormData, key: string, label: string, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const nilai = Number(formData.get(key));
  if (!Number.isFinite(nilai) || nilai < min || nilai > max) throw new GagalAksi(`${label} harus berupa angka ${min}–${max}.`);
  return nilai;
}

export function idDari(formData: FormData, key = "id") {
  const id = Number(formData.get(key));
  if (!Number.isInteger(id) || id <= 0) throw new GagalAksi("Data tidak valid. Muat ulang halaman lalu coba lagi.");
  return id;
}

export function opsionalId(formData: FormData, key: string) {
  const id = Number(formData.get(key));
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function tanggal(formData: FormData, key: string) {
  const nilai = teks(formData, key, 10);
  if (!nilai) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nilai) || Number.isNaN(Date.parse(nilai))) throw new GagalAksi("Format tanggal tidak valid.");
  return nilai;
}

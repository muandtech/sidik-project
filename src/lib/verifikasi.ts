import "server-only";
import { createHmac } from "node:crypto";
import QRCode from "qrcode";
import { db, queryOne } from "@/lib/db";
import { urlAplikasi } from "@/lib/email";

// Kode verifikasi dokumen resmi (FR-AK-13, FR-KEU-10, FR-LAY-07). Kode stabil selama isi pokok dokumen sama.

const HURUF = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function kodeDari(isi: string) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET belum diatur di .env.local");
  const h = createHmac("sha256", secret).update(isi).digest();
  return Array.from(h.subarray(0, 12), (b) => HURUF[b % HURUF.length]).join("");
}

/** Mendaftarkan dokumen dan mengembalikan kode, URL verifikasi, serta QR (SVG). */
export async function terbitkanKode(jenis: string, pemilik: string, ringkasan: Record<string, unknown>) {
  const isi = JSON.stringify({ jenis, pemilik, ringkasan });
  const kode = kodeDari(isi);
  await db.execute("INSERT IGNORE INTO dokumen_verifikasi (kode, jenis, pemilik, ringkasan) VALUES (?, ?, ?, ?)", [
    kode,
    jenis,
    pemilik.slice(0, 160),
    JSON.stringify(ringkasan),
  ]);
  const url = urlAplikasi(`/verifikasi/${kode}`);
  const qr = await QRCode.toString(url, { type: "svg", margin: 0, width: 96, errorCorrectionLevel: "M" });
  return { kode, url, qr };
}

export function getDokumen(kode: string) {
  return queryOne<{ kode: string; jenis: string; pemilik: string; ringkasan: string; created_at: string }>(
    "SELECT kode, jenis, pemilik, ringkasan, created_at FROM dokumen_verifikasi WHERE kode = ?",
    [kode.toUpperCase()],
  );
}

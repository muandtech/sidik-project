import "server-only";
import { after } from "next/server";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { db, query } from "@/lib/db";
import { kirimEmail, smtpAktif, urlAplikasi } from "@/lib/email";

// Notifikasi in-app + email/WhatsApp untuk event penting (FR-LAY-05). Email/WA lewat outbox notifikasi_keluar.

type Opsi = {
  userId: number;
  judul: string;
  pesan: string;
  tipe?: "peringatan" | "dokumen" | "jadwal" | "info";
  tautan?: string;
  kanal?: ("email" | "whatsapp")[];
};

/** Menyimpan notifikasi in-app dan mengantrekan email/WA di transaksi yang sama; dikirim setelah commit. */
export async function kirimNotifikasi(conn: PoolConnection, o: Opsi) {
  await conn.execute("INSERT INTO notifikasi (user_id, judul, pesan, tipe, tautan) VALUES (?, ?, ?, ?, ?)", [
    o.userId,
    o.judul.slice(0, 160),
    o.pesan.slice(0, 255),
    o.tipe ?? "info",
    o.tautan ?? null,
  ]);
  if (!o.kanal?.length) return;
  const [[u]] = await conn.query<RowDataPacket[]>(
    `SELECT u.email, COALESCE(m.no_hp, d.no_hp) AS hp FROM users u
       LEFT JOIN mahasiswa m ON m.user_id = u.id LEFT JOIN dosen d ON d.user_id = u.id WHERE u.id = ?`,
    [o.userId],
  );
  if (!u) return;
  const teks = `${o.pesan}${o.tautan ? `\n\n${urlAplikasi(o.tautan)}` : ""}`;
  for (const kanal of o.kanal) {
    const tujuan = kanal === "email" ? u.email : normalisasiHp(u.hp);
    if (!tujuan) continue;
    await conn.execute("INSERT INTO notifikasi_keluar (user_id, kanal, tujuan, subjek, pesan) VALUES (?, ?, ?, ?, ?)", [
      o.userId,
      kanal,
      tujuan,
      o.judul.slice(0, 160),
      teks,
    ]);
  }
  after(() => kirimNotifikasiTertunda().catch((e) => console.error("[notifikasi]", e)));
}

/** "+62 812-3456" / "0812..." → "62812..."; null bila tidak tampak seperti nomor HP. */
function normalisasiHp(hp: string | null) {
  const d = (hp ?? "").replace(/\D/g, "");
  if (d.length < 9) return null;
  return d.startsWith("0") ? `62${d.slice(1)}` : d;
}

async function kirimWhatsapp(tujuan: string, pesan: string) {
  const url = process.env.WA_API_URL;
  if (!url) return false;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(process.env.WA_API_TOKEN ? { Authorization: process.env.WA_API_TOKEN } : {}) },
    body: JSON.stringify({ target: tujuan, message: pesan }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return true;
}

/** Mengirim antrean email/WA; kanal yang belum dikonfigurasi ditandai "dilewati" agar tercatat. */
export async function kirimNotifikasiTertunda(batas = 100) {
  const antre = await query<{ id: number; kanal: "email" | "whatsapp"; tujuan: string; subjek: string; pesan: string; percobaan: number }>(
    "SELECT id, kanal, tujuan, subjek, pesan, percobaan FROM notifikasi_keluar WHERE status = 'menunggu' ORDER BY id LIMIT ?",
    [batas],
  );
  let terkirim = 0;
  for (const n of antre) {
    const [klaim] = await db.execute("UPDATE notifikasi_keluar SET percobaan = percobaan + 1 WHERE id = ? AND percobaan = ?", [n.id, n.percobaan]);
    if ((klaim as { affectedRows: number }).affectedRows === 0) continue;
    try {
      const ok =
        n.kanal === "email"
          ? smtpAktif() && (await kirimEmail({ ke: n.tujuan, subjek: n.subjek, teks: n.pesan }))
          : await kirimWhatsapp(n.tujuan, `*${n.subjek}*\n${n.pesan}`);
      await db.execute(
        `UPDATE notifikasi_keluar SET status = ?, terkirim_at = IF(? = 'terkirim', NOW(), NULL), pesan_error = ? WHERE id = ?`,
        ok ? ["terkirim", "terkirim", null, n.id] : ["dilewati", "dilewati", `${n.kanal === "email" ? "SMTP" : "WA_API_URL"} belum dikonfigurasi`, n.id],
      );
      if (ok) terkirim++;
    } catch (e) {
      const pesan = e instanceof Error ? e.message.slice(0, 255) : "gagal";
      await db.execute("UPDATE notifikasi_keluar SET status = IF(percobaan >= 5, 'gagal', 'menunggu'), pesan_error = ? WHERE id = ?", [pesan, n.id]);
    }
  }
  return { diproses: antre.length, terkirim };
}

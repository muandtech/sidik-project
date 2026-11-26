"use server";

import { randomBytes } from "node:crypto";
import type { RowDataPacket } from "mysql2/promise";
import { headers } from "next/headers";
import { GagalAksi, jalankan, teks, type AksiState } from "@/lib/aksi";
import { catatAudit } from "@/lib/audit";
import { db, withTransaction } from "@/lib/db";
import { prosesCallback } from "@/lib/pembayaran/callback";
import { BANK, getGateway, tandaTanganSimulator, type Bank } from "@/lib/pembayaran/gateway";
import { requireIzin } from "@/lib/rbac";

const BERLAKU_MENIT = 24 * 60;

/**
 * SD-S4-04: membuat VA/QRIS untuk satu tagihan bayar sekaligus atau satu termin. Pembayaran aktif yang
 * belum kedaluwarsa untuk sasaran & metode yang sama dipakai ulang; yang kedaluwarsa dapat dibuat ulang.
 */
export async function buatPembayaran(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("tagihan", "C");
  return jalankan(async () => {
    const [jenis, idTeks] = teks(formData, "sasaran").split("-");
    const sasaranId = Number(idTeks);
    const metode = teks(formData, "metode") === "qris" ? "qris" : "va";
    const bank = (metode === "va" ? teks(formData, "bank") : null) as Bank | null;
    if (metode === "va" && !(bank && bank in BANK)) throw new GagalAksi("Pilih bank Virtual Account.");
    if (!["tagihan", "termin"].includes(jenis) || !Number.isInteger(sasaranId)) throw new GagalAksi("Tagihan tidak valid.");
    const gateway = getGateway();

    const target = await withTransaction(async (conn) => {
      const [[t]] = await conn.query<RowDataPacket[]>(
        `SELECT t.id AS tagihan_id, tt.id AS termin_id, COALESCE(tt.jumlah, t.jumlah - t.dibayar) AS jumlah,
                COALESCE(tt.status = 'lunas', t.status = 'lunas') AS lunas, t.no_tagihan,
                (SELECT COUNT(*) FROM tagihan_termin x WHERE x.tagihan_id = t.id) AS jml_termin
           FROM tagihan t JOIN mahasiswa m ON m.id = t.mahasiswa_id
           ${jenis === "termin" ? "JOIN tagihan_termin tt ON tt.tagihan_id = t.id AND tt.id = ?" : "LEFT JOIN tagihan_termin tt ON 1 = 0"}
          WHERE m.user_id = ? AND t.status_terbit = 'terbit' ${jenis === "tagihan" ? "AND t.id = ?" : ""} FOR UPDATE`,
        jenis === "termin" ? [sasaranId, user.userId] : [user.userId, sasaranId],
      );
      if (!t) throw new GagalAksi("Tagihan tidak ditemukan.");
      if (Number(t.lunas)) throw new GagalAksi("Tagihan ini sudah lunas.");
      if (jenis === "tagihan" && Number(t.jml_termin) > 0) throw new GagalAksi("Tagihan ini dicicil; bayar per bulan.");
      await conn.execute(
        "UPDATE pembayaran_online SET status = 'kedaluwarsa' WHERE tagihan_id = ? AND status = 'menunggu' AND expires_at <= NOW()",
        [t.tagihan_id],
      );
      const [[aktif]] = await conn.query<RowDataPacket[]>(
        `SELECT order_id FROM pembayaran_online WHERE tagihan_id = ? AND termin_id <=> ? AND metode = ? AND bank <=> ?
            AND status = 'menunggu' AND expires_at > NOW() AND jumlah = ?`,
        [t.tagihan_id, t.termin_id, metode, bank, t.jumlah],
      );
      return {
        tagihan_id: Number(t.tagihan_id),
        termin_id: t.termin_id === null ? null : Number(t.termin_id),
        jumlah: Number(t.jumlah),
        no_tagihan: String(t.no_tagihan),
        aktif: aktif?.order_id as string | undefined,
      };
    });
    if (target.aktif) return "Kode pembayaran yang masih berlaku ditampilkan.";

    const orderId = `${target.no_tagihan}-${Date.now().toString(36)}${randomBytes(2).toString("hex")}`.toUpperCase().slice(0, 50);
    const hasil = await gateway.buat({
      orderId,
      jumlah: Number(target.jumlah),
      metode,
      bank: bank ?? undefined,
      nama: user.nama,
      email: user.email,
      berlakuMenit: BERLAKU_MENIT,
    });
    await withTransaction(async (conn) => {
      await conn.execute(
        `INSERT INTO pembayaran_online (order_id, tagihan_id, termin_id, provider, metode, bank, nomor_va, qris_string, jumlah, expires_at, ref_gateway)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW() + INTERVAL ? MINUTE, ?)`,
        [orderId, target.tagihan_id, target.termin_id, gateway.nama, metode, bank, hasil.nomorVa ?? null, hasil.qrisString ?? null, target.jumlah, BERLAKU_MENIT, hasil.refGateway],
      );
      await catatAudit(user.userId, "pembayaran_buat", `${orderId} · ${metode}${bank ? ` ${bank}` : ""}`, conn);
    });
    return metode === "va" ? "Nomor Virtual Account dibuat." : "Kode QRIS dibuat.";
  });
}

/** Mode sandbox: mensimulasikan pembayaran sukses lewat callback bertanda tangan (bukan untuk production). */
export async function simulasiBayar(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("tagihan", "C");
  return jalankan(async () => {
    const gateway = getGateway();
    if (gateway.nama !== "simulator") throw new GagalAksi("Simulasi hanya tersedia di mode simulator.");
    const orderId = teks(formData, "order_id", 50);
    const [[b]] = await db.query<RowDataPacket[]>(
      `SELECT p.jumlah FROM pembayaran_online p JOIN tagihan t ON t.id = p.tagihan_id JOIN mahasiswa m ON m.id = t.mahasiswa_id
        WHERE p.order_id = ? AND m.user_id = ?`,
      [orderId, user.userId],
    );
    if (!b) throw new GagalAksi("Pembayaran tidak ditemukan.");
    const body = JSON.stringify({ order_id: orderId, status: "paid", amount: Number(b.jumlah), ref: `SIMREF-${Date.now()}` });
    const h = new Headers({ "x-callback-signature": tandaTanganSimulator(body) });
    const ip = (await headers()).get("x-forwarded-for");
    const hasil = await prosesCallback("simulator", body, h, ip);
    if (hasil.status !== 200) throw new GagalAksi(`Callback ditolak: ${hasil.pesan}`);
    return "Pembayaran berhasil (simulasi). Status tagihan, kuitansi, dan akses KRS diperbarui otomatis.";
  });
}

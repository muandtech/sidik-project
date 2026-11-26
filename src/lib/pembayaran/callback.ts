import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { db, withTransaction } from "@/lib/db";
import { formatRupiah, tanggalHariIniWib } from "@/lib/format";
import { BANK, getGateway, type Bank } from "@/lib/pembayaran/gateway";
import { kunciTagihan, lunasiTagihan, lunasiTermin, terminDari } from "@/lib/pelunasan";

/**
 * Memproses status pembayaran online yang sudah tepercaya (dari callback bertanda tangan atau cek status/rekonsiliasi):
 * idempoten (BR-SD-09), memeriksa nominal, lalu melunasi tagihan/termin lewat jalur verifikasi yang sama.
 */
export async function terapkanStatusPembayaran(
  cb: { orderId: string; ref: string | null; status: string; jumlah: number | null },
  sumber: string,
) {
  return withTransaction(async (conn) => {
    const [[bayar]] = await conn.query<RowDataPacket[]>("SELECT * FROM pembayaran_online WHERE order_id = ? FOR UPDATE", [cb.orderId]);
    if (!bayar) return "diabaikan: order tidak dikenal";
    if (bayar.status === "lunas") return "duplikat diabaikan (sudah lunas)"; // BR-SD-09
    if (cb.status === "kedaluwarsa" || cb.status === "batal") {
      await conn.execute("UPDATE pembayaran_online SET status = ? WHERE id = ?", [cb.status, bayar.id]);
      return `status → ${cb.status}`;
    }
    if (cb.status !== "lunas") return `status ${cb.status} dicatat`;
    if (cb.jumlah !== null && cb.jumlah !== Number(bayar.jumlah)) {
      throw new Error(`Jumlah ${formatRupiah(cb.jumlah)} tidak sama dengan tagihan ${formatRupiah(bayar.jumlah)} (order ${bayar.order_id}).`);
    }
    const metode = bayar.metode === "qris" ? "QRIS" : `Virtual Account ${BANK[bayar.bank as Bank] ?? ""}`.trim();
    const pembayaran = { tanggal: tanggalHariIniWib(), metode, catatan: `Otomatis ${sumber} · ${cb.ref ?? bayar.order_id}` };
    let keterangan = "lunas diproses";
    if (bayar.termin_id) {
      const { tagihan, termin } = await terminDari(conn, bayar.termin_id);
      if (termin.status === "lunas") keterangan = "target sudah lunas sebelumnya — periksa kemungkinan bayar ganda";
      else await lunasiTermin(conn, null, tagihan, termin, pembayaran, `lunas via ${metode}`);
    } else {
      const tagihan = await kunciTagihan(conn, bayar.tagihan_id);
      if (tagihan.status === "lunas") keterangan = "target sudah lunas sebelumnya — periksa kemungkinan bayar ganda";
      else await lunasiTagihan(conn, null, tagihan, pembayaran, `lunas via ${metode}`);
    }
    await conn.execute("UPDATE pembayaran_online SET status = 'lunas', paid_at = NOW(), ref_gateway = COALESCE(?, ref_gateway) WHERE id = ?", [cb.ref, bayar.id]);
    // Pembayaran lain yang masih menunggu untuk sasaran yang sama dibatalkan agar tidak dibayar dua kali.
    await conn.execute(
      "UPDATE pembayaran_online SET status = 'batal' WHERE tagihan_id = ? AND termin_id <=> ? AND status = 'menunggu' AND id <> ?",
      [bayar.tagihan_id, bayar.termin_id, bayar.id],
    );
    return keterangan;
  });
}

/** Memberi tahu seluruh Admin Keuangan bila callback gagal diproses (SD-S4-05: kegagalan memicu alert). */
export async function alertKeuangan(pesan: string) {
  await db.execute(
    `INSERT INTO notifikasi (user_id, judul, pesan, tipe, tautan)
     SELECT id, 'Callback Pembayaran Bermasalah', ?, 'peringatan', '/admin-keuangan/rekonsiliasi' FROM users
      WHERE status = 'aktif' AND (role = 'keuangan' OR id IN (SELECT user_id FROM user_role WHERE role = 'keuangan'))`,
    [pesan.slice(0, 255)],
  );
  console.error("[callback pembayaran]", pesan);
}

/**
 * FR-KEU-06 / BR-SD-08/09: verifikasi signature, catat payload, proses idempoten.
 * Tagihan/termin di-ACC lunas memakai jalur yang sama dengan verifikasi manual → kuitansi, notifikasi, buka KRS.
 */
export async function prosesCallback(provider: string, body: string, headers: Headers, ip: string | null) {
  const gateway = getGateway(provider);
  const whitelist = (process.env.PAYMENT_CALLBACK_IP_WHITELIST ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const cb = gateway.verifikasi(body, headers);
  const catat = (hasil: string, valid = cb.valid) =>
    db.execute("INSERT INTO callback_log (provider, order_id, ref_gateway, payload, signature_valid, hasil, ip_address) VALUES (?, ?, ?, ?, ?, ?, ?)", [
      provider,
      cb.orderId,
      cb.ref,
      body.slice(0, 60000),
      valid ? 1 : 0,
      hasil.slice(0, 255),
      ip,
    ]);

  if (whitelist.length && (!ip || !whitelist.includes(ip))) {
    await catat(`ditolak: IP ${ip ?? "-"} tidak ada di whitelist`, false);
    return { status: 403, pesan: "forbidden" };
  }
  if (!cb.valid) {
    await catat("ditolak: signature tidak valid");
    return { status: 401, pesan: "invalid signature" };
  }
  if (!cb.orderId) {
    await catat("ditolak: order_id kosong");
    return { status: 400, pesan: "order_id kosong" };
  }

  try {
    const hasil = await terapkanStatusPembayaran({ orderId: cb.orderId, ref: cb.ref, status: cb.status, jumlah: cb.jumlah }, gateway.nama);
    await catat(hasil);
    if (hasil.includes("bayar ganda")) await alertKeuangan(`Order ${cb.orderId}: ${hasil}.`);
    return { status: 200, pesan: hasil };
  } catch (e) {
    const pesan = e instanceof Error ? e.message : "gagal diproses";
    await catat(`gagal: ${pesan}`);
    await alertKeuangan(`Order ${cb.orderId}: ${pesan}`);
    // 500 agar gateway mengirim ulang callback (retry) setelah masalah diperbaiki.
    return { status: 500, pesan: "gagal diproses" };
  }
}

"use server";

import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { GagalAksi, idDari, jalankan, teks, type AksiState } from "@/lib/aksi";
import { catatAudit } from "@/lib/audit";
import { db, withTransaction } from "@/lib/db";
import { terapkanStatusPembayaran } from "@/lib/pembayaran/callback";
import { requireIzin } from "@/lib/rbac";

/**
 * FR-KEU-13: mencocokkan laporan settlement (CSV: order_id, amount[, status]) dengan transaksi sistem.
 * Selisih dicatat untuk ditindaklanjuti; tidak ada status yang berubah otomatis.
 */
export async function unggahSettlement(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("tagihan", "A");
  return jalankan(async () => {
    const berkas = formData.get("berkas");
    if (!(berkas instanceof File) || berkas.size === 0) throw new GagalAksi("Pilih berkas CSV settlement.");
    if (berkas.size > 5 * 1024 * 1024) throw new GagalAksi("Berkas maksimal 5 MB.");
    const baris = (await berkas.text()).replace(/^﻿/, "").split(/\r?\n/).filter((b) => b.trim()).map((b) => b.split(/[;,]/).map((x) => x.trim().replace(/^"|"$/g, "")));
    const header = (baris.shift() ?? []).map((h) => h.toLowerCase());
    const iOrder = header.findIndex((h) => ["order_id", "order id", "orderid"].includes(h));
    const iJumlah = header.findIndex((h) => ["amount", "gross_amount", "jumlah", "nominal"].includes(h));
    const iStatus = header.findIndex((h) => ["status", "transaction_status"].includes(h));
    if (iOrder < 0 || iJumlah < 0) throw new GagalAksi("Kolom order_id dan amount wajib ada di baris judul.");
    const settlement = new Map<string, number>();
    for (const b of baris) {
      const st = iStatus >= 0 ? (b[iStatus] ?? "").toLowerCase() : "settlement";
      if (!["settlement", "success", "paid", "sukses", "lunas"].includes(st)) continue;
      settlement.set(b[iOrder], Math.round(Number(String(b[iJumlah]).replace(/[^\d.]/g, ""))));
    }
    if (settlement.size === 0) throw new GagalAksi("Tidak ada transaksi sukses di berkas.");

    return withTransaction(async (conn) => {
      const [sistem] = await conn.query<RowDataPacket[]>(
        "SELECT order_id, jumlah, status FROM pembayaran_online WHERE order_id IN (?) OR (status = 'lunas' AND paid_at >= NOW() - INTERVAL 2 DAY)",
        [[...settlement.keys()]],
      );
      const peta = new Map(sistem.map((s) => [String(s.order_id), s]));
      const selisih: [string, string, number | null, number | null][] = [];
      let cocok = 0;
      for (const [order, jumlah] of settlement) {
        const s = peta.get(order);
        if (!s) selisih.push([order, "order_tidak_dikenal", jumlah, null]);
        else if (Number(s.jumlah) !== jumlah) selisih.push([order, "nominal_beda", jumlah, Number(s.jumlah)]);
        else if (s.status !== "lunas") selisih.push([order, "tidak_tercatat", jumlah, Number(s.jumlah)]);
        else cocok++;
      }
      for (const s of sistem.filter((x) => x.status === "lunas" && !settlement.has(String(x.order_id)))) {
        selisih.push([String(s.order_id), "tidak_ada_di_settlement", null, Number(s.jumlah)]);
      }
      const total = [...settlement.values()].reduce((n, v) => n + v, 0);
      const [r] = await conn.execute<ResultSetHeader>(
        "INSERT INTO rekonsiliasi (nama_berkas, jumlah_baris, cocok, selisih, total_settlement, dibuat_oleh) VALUES (?, ?, ?, ?, ?, ?)",
        [berkas.name.slice(0, 160), settlement.size, cocok, selisih.length, total, user.userId],
      );
      for (const s of selisih) {
        await conn.execute(
          "INSERT INTO rekonsiliasi_selisih (rekonsiliasi_id, order_id, jenis, jumlah_settlement, jumlah_sistem) VALUES (?, ?, ?, ?, ?)",
          [r.insertId, ...s],
        );
      }
      await catatAudit(user.userId, "rekonsiliasi", `${berkas.name}: ${cocok} cocok, ${selisih.length} selisih`, conn);
      return `${settlement.size} transaksi diperiksa: ${cocok} cocok, ${selisih.length} selisih ditandai.`;
    });
  });
}

/** Selisih "tidak tercatat" (dibayar di gateway tapi sistem belum lunas) dapat diproses lunas setelah diperiksa. */
export async function prosesSelisih(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("tagihan", "A");
  return jalankan(async () => {
    const id = idDari(formData);
    const catatan = teks(formData, "catatan", 255);
    const lunaskan = formData.get("aksi") === "lunaskan";
    const [[s]] = await db.query<RowDataPacket[]>("SELECT * FROM rekonsiliasi_selisih WHERE id = ? AND status = 'terbuka'", [id]);
    if (!s) throw new GagalAksi("Selisih tidak ditemukan atau sudah selesai.");
    let hasil = "ditandai selesai";
    if (lunaskan) {
      if (s.jenis !== "tidak_tercatat") throw new GagalAksi("Hanya selisih 'tidak tercatat' yang dapat diproses lunas.");
      hasil = await terapkanStatusPembayaran({ orderId: s.order_id, ref: `REKON-${id}`, status: "lunas", jumlah: Number(s.jumlah_settlement) }, "rekonsiliasi");
    } else if (catatan.length < 5) {
      throw new GagalAksi("Tulis catatan tindak lanjut (minimal 5 karakter).");
    }
    await withTransaction(async (conn) => {
      await conn.execute(
        "UPDATE rekonsiliasi_selisih SET status = 'selesai', catatan = ?, diselesaikan_oleh = ?, diselesaikan_at = NOW() WHERE id = ?",
        [catatan || hasil, user.userId, id],
      );
      await catatAudit(user.userId, "rekonsiliasi_selisih", `${s.order_id}: ${hasil}${catatan ? ` · ${catatan}` : ""}`, conn);
    });
    return `Selisih ${s.order_id}: ${hasil}.`;
  });
}

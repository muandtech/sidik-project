import "server-only";
import type { PoolConnection } from "mysql2/promise";

/**
 * Membentuk termin bulanan (BR-SD-13): nominal dibagi rata, sisa pembulatan masuk termin terakhir,
 * termin ke-k jatuh tempo k-1 bulan setelah `mulai`; jatuh tempo tagihan = termin terakhir.
 */
export async function bentukTermin(conn: PoolConnection, tagihanId: number, total: number, jumlahTermin: number, mulai: string) {
  const perTermin = Math.floor(total / jumlahTermin);
  for (let k = 1; k <= jumlahTermin; k++) {
    const jumlah = k === jumlahTermin ? total - perTermin * (jumlahTermin - 1) : perTermin;
    await conn.execute(
      "INSERT INTO tagihan_termin (tagihan_id, termin_ke, jumlah, jatuh_tempo) VALUES (?, ?, ?, DATE_ADD(?, INTERVAL ? MONTH))",
      [tagihanId, k, jumlah, mulai, k - 1],
    );
  }
  await conn.execute("UPDATE tagihan SET jatuh_tempo = DATE_ADD(?, INTERVAL ? MONTH) WHERE id = ?", [mulai, jumlahTermin - 1, tagihanId]);
}

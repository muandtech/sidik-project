import "server-only";
import { db, query, withTransaction } from "@/lib/db";
import { formatBulan, formatRupiah, formatTanggal } from "@/lib/format";
import { kirimNotifikasi } from "@/lib/notifikasi";

// FR-KEU-12: pengingat otomatis H-7, H-3, H-1 sebelum jatuh tempo; setiap pengingat hanya dikirim sekali.

const HARI = [7, 3, 1];

export async function kirimPengingatTagihan() {
  const target = await query<{ kunci: string; user_id: number; jumlah: string; jatuh_tempo: string; label: string; h: number }>(
    `SELECT CONCAT('termin-', tt.id, '-H', DATEDIFF(tt.jatuh_tempo, CURDATE())) AS kunci, m.user_id, tt.jumlah, tt.jatuh_tempo,
            CONCAT('Cicilan ', tt.termin_ke) AS label, DATEDIFF(tt.jatuh_tempo, CURDATE()) AS h
       FROM tagihan_termin tt JOIN tagihan t ON t.id = tt.tagihan_id JOIN mahasiswa m ON m.id = t.mahasiswa_id
      WHERE tt.status = 'belum_bayar' AND t.status_terbit = 'terbit' AND DATEDIFF(tt.jatuh_tempo, CURDATE()) IN (?)
     UNION ALL
     SELECT CONCAT('tagihan-', t.id, '-H', DATEDIFF(t.jatuh_tempo, CURDATE())), m.user_id, t.jumlah - t.dibayar, t.jatuh_tempo,
            t.jenis_pembayaran, DATEDIFF(t.jatuh_tempo, CURDATE())
       FROM tagihan t JOIN mahasiswa m ON m.id = t.mahasiswa_id
      WHERE t.status = 'belum_lunas' AND t.status_terbit = 'terbit'
        AND NOT EXISTS (SELECT 1 FROM tagihan_termin tt WHERE tt.tagihan_id = t.id)
        AND DATEDIFF(t.jatuh_tempo, CURDATE()) IN (?)`,
    [HARI, HARI],
  );
  let dikirim = 0;
  for (const p of target) {
    await withTransaction(async (conn) => {
      const [hasil] = await conn.execute("INSERT IGNORE INTO pengingat_terkirim (kunci) VALUES (?)", [p.kunci]);
      if ((hasil as { affectedRows: number }).affectedRows === 0) return;
      await kirimNotifikasi(conn, {
        userId: p.user_id,
        judul: `Pengingat: ${p.label} jatuh tempo ${p.h} hari lagi`,
        pesan: `${p.label} ${formatBulan(p.jatuh_tempo)} sebesar ${formatRupiah(p.jumlah)} jatuh tempo ${formatTanggal(p.jatuh_tempo)}.`,
        tipe: "peringatan",
        tautan: "/keuangan",
        kanal: ["email", "whatsapp"],
      });
      dikirim++;
    });
  }
  await db.execute("DELETE FROM pengingat_terkirim WHERE created_at < NOW() - INTERVAL 120 DAY");
  return { kandidat: target.length, dikirim };
}

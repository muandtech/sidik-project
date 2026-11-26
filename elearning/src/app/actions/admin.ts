"use server";

import { jalankan, type AksiState } from "@/lib/aksi";
import { catatAudit } from "@/lib/audit";
import { db, query, withTransaction } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { syncKelas, syncPeserta } from "@/lib/sync";

/** FR-EL-21: sinkron ulang kelas & peserta dari SIDIK. */
export async function sinkronUlang(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser("admin");
  return jalankan(async () => {
    if (formData.get("jenis") === "peserta") {
      const c = await query<{ id: number }>("SELECT id FROM courses WHERE status = 'aktif'");
      for (const x of c) await syncPeserta(x.id);
      await catatAudit(user.id, "sync_ulang", `peserta ${c.length} kelas`);
      return `Peserta ${c.length} kelas disinkronkan ulang.`;
    }
    const h = await syncKelas({ semua: true });
    await catatAudit(user.id, "sync_ulang", `kelas ${h.kelas}`);
    return `${h.kelas} kelas disinkronkan beserta pesertanya.`;
  });
}

/** FR-EL-22: konfigurasi E-Learning. */
export async function simpanKonfigurasi(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireUser("admin");
  return jalankan(async () => {
    return withTransaction(async (conn) => {
      const rows = await query<{ kunci: string; nilai: string }>("SELECT kunci, nilai FROM pengaturan");
      const ubah: Record<string, string> = {};
      for (const r of rows) {
        const v = formData.get(`p_${r.kunci}`);
        if (v !== null && String(v).trim() !== r.nilai) {
          await conn.execute("UPDATE pengaturan SET nilai = ? WHERE kunci = ?", [String(v).trim(), r.kunci]);
          ubah[r.kunci] = String(v).trim();
        }
      }
      if (Object.keys(ubah).length) await catatAudit(user.id, "konfigurasi", Object.keys(ubah).join(", "), conn, ubah);
      return `${Object.keys(ubah).length} pengaturan disimpan.`;
    });
  });
}

export async function bersihkanLog(): Promise<AksiState> {
  await requireUser("admin");
  return jalankan(async () => {
    await db.execute("DELETE FROM sync_log WHERE created_at < NOW() - INTERVAL 90 DAY");
    return "Log sinkronisasi lebih dari 90 hari dihapus.";
  });
}

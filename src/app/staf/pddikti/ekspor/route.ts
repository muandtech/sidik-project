import type { NextRequest } from "next/server";
import { keCsv, responsCsv } from "@/lib/csv";
import { db, queryOne } from "@/lib/db";
import { JENIS_PDDIKTI, siapkanEkspor, type JenisPddikti } from "@/lib/pddikti";
import { punyaIzin } from "@/lib/rbac";
import { getSessionUser } from "@/lib/session";

// FR-AK-19: unduh berkas format Neo Feeder; setiap ekspor dicatat beserta error per data.
export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || !(await punyaIzin(user, "master", "U"))) return new Response("Tidak diizinkan.", { status: 403 });
  const jenis = req.nextUrl.searchParams.get("jenis") as JenisPddikti;
  const ta = await queryOne<{ id: number; kode: string }>("SELECT id, kode FROM tahun_akademik WHERE id = ?", [Number(req.nextUrl.searchParams.get("ta")) || 0]);
  if (!ta || !(jenis in JENIS_PDDIKTI)) return new Response("Parameter tidak valid.", { status: 400 });
  const hasil = await siapkanEkspor(jenis, ta);
  await db.execute("INSERT INTO pddikti_ekspor (jenis, tahun_akademik_id, jumlah, jumlah_error, errors, dibuat_oleh) VALUES (?, ?, ?, ?, ?, ?)", [
    jenis,
    ta.id,
    hasil.baris.length,
    hasil.errors.length,
    JSON.stringify(hasil.errors.slice(0, 500)),
    user.userId,
  ]);
  return responsCsv(`feeder-${jenis}-${ta.kode}.csv`, keCsv(hasil.header, hasil.baris));
}

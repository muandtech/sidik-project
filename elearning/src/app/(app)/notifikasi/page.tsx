import type { Metadata } from "next";
import Link from "next/link";
import { db, query } from "@/lib/db";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { formatTanggal } from "@/lib/format";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Notifikasi" };

export default async function NotifikasiPage() {
  const user = await requireUser();
  const daftar = await query<{ id: number; judul: string; pesan: string; tautan: string | null; dibaca_at: string | null; created_at: string }>(
    "SELECT id, judul, pesan, tautan, dibaca_at, created_at FROM notifikasi WHERE sidik_user_id = ? ORDER BY id DESC LIMIT 100",
    [user.sidikUserId],
  );
  // Membuka halaman notifikasi menandai semuanya dibaca.
  await db.execute("UPDATE notifikasi SET dibaca_at = NOW() WHERE sidik_user_id = ? AND dibaca_at IS NULL", [user.sidikUserId]);
  return (
    <>
      <PageHeader boxed title="Notifikasi" />
      <Card>
        {daftar.length === 0 ? <div className="p-5"><EmptyState>Belum ada notifikasi.</EmptyState></div> : (
          <ul className="divide-y divide-line">
            {daftar.map((n) => (
              <li key={n.id} className={`px-4 py-3 text-sm sm:px-5 ${n.dibaca_at ? "" : "bg-green-50/70"}`}>
                {n.tautan ? <Link href={n.tautan} className="font-semibold hover:text-campus">{n.judul}</Link> : <span className="font-semibold">{n.judul}</span>}
                <span className="block text-[13px] text-gray-600">{n.pesan}</span>
                <span className="text-xs text-muted">{formatTanggal(n.created_at, true)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

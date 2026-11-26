import { bukaNotifikasi, tandaiSemuaDibaca } from "@/app/actions/notifikasi";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { query } from "@/lib/db";
import { formatWaktuRelatif } from "@/lib/format";

type Baris = { id: number; judul: string; pesan: string; tipe: string; tautan: string | null; dibaca_at: string | null; created_at: string };

// FR-LAY-04: pusat notifikasi in-app dengan status dibaca/belum dibaca.
export async function DaftarNotifikasi({ userId, filter }: { userId: number; filter: string }) {
  const belum = filter === "belum";
  const daftar = await query<Baris>(
    `SELECT id, judul, pesan, tipe, tautan, dibaca_at, created_at FROM notifikasi
      WHERE user_id = ? ${belum ? "AND dibaca_at IS NULL" : ""} ORDER BY created_at DESC, id DESC LIMIT 100`,
    [userId],
  );
  const jumlahBelum = (
    await query<{ n: number }>("SELECT COUNT(*) AS n FROM notifikasi WHERE user_id = ? AND dibaca_at IS NULL", [userId])
  )[0]?.n;

  return (
    <>
      <PageHeader
        boxed
        title="Notifikasi"
        description={`${jumlahBelum ?? 0} belum dibaca`}
        actions={
          Number(jumlahBelum) > 0 && (
            <form action={tandaiSemuaDibaca}>
              <button type="submit" className="rounded-lg border border-line bg-white px-3.5 py-2 text-[13px] font-semibold hover:bg-canvas">
                Tandai semua dibaca
              </button>
            </form>
          )
        }
      />
      <Card>
        <nav aria-label="Filter notifikasi" className="flex gap-2 border-b border-line p-4 sm:px-5">
          {[
            { v: "", l: "Semua" },
            { v: "belum", l: "Belum dibaca" },
          ].map((f) => (
            <a
              key={f.v}
              href={f.v ? `?filter=${f.v}` : "?"}
              aria-current={filter === f.v ? "page" : undefined}
              className={`rounded-full border px-3 py-1 text-[13px] font-semibold ${
                filter === f.v ? "border-brand bg-brand text-white" : "border-line hover:bg-canvas"
              }`}
            >
              {f.l}
            </a>
          ))}
        </nav>
        {daftar.length === 0 ? (
          <div className="p-4 sm:p-5">
            <EmptyState>{belum ? "Semua notifikasi sudah dibaca." : "Belum ada notifikasi."}</EmptyState>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {daftar.map((n) => (
              <li key={n.id}>
                <form action={bukaNotifikasi}>
                  <input type="hidden" name="id" value={n.id} />
                  <input type="hidden" name="tautan" value={n.tautan ?? ""} />
                  <button type="submit" className={`flex w-full gap-3 px-4 py-3 text-left hover:bg-canvas sm:px-5 ${n.dibaca_at ? "" : "bg-brand-soft/60"}`}>
                    <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.dibaca_at ? "bg-transparent" : "bg-brand"}`} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className={`block text-sm ${n.dibaca_at ? "font-medium" : "font-bold"}`}>
                        {n.judul}
                        {!n.dibaca_at && <span className="sr-only"> (belum dibaca)</span>}
                      </span>
                      <span className="block text-[13px] text-gray-600">{n.pesan}</span>
                      <span className="mt-0.5 block text-xs text-muted">{formatWaktuRelatif(n.created_at)}</span>
                    </span>
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { getTahunAktif, labelTA } from "@/lib/akademik";
import { query } from "@/lib/db";
import { lingkupKrs } from "@/lib/krs-staf";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Monitoring Perwalian" };

const KRS = { draf: "Draf", diajukan: "Menunggu PA", disetujui: "Disetujui", ditolak: "Ditolak" } as const;

// FR-AK-17: IPK, SKS tempuh, dan status mahasiswa bimbingan (Dosen PA) atau prodi (Kaprodi).
export default async function PerwalianPage() {
  const user = await requireIzin("krs", "A");
  const ta = await getTahunAktif();
  const lingkup = lingkupKrs(user);
  const mhs = await query<{
    id: number;
    nim: string;
    nama: string;
    prodi: string;
    angkatan: number;
    semester: number;
    status_akademik: string;
    ipk: string | null;
    total_sks: number;
    dosen_pa: string | null;
    krs_id: number | null;
    krs_status: keyof typeof KRS | null;
    boleh_krs: number;
  }>(
    `SELECT m.id, m.nim, m.nama, p.nama AS prodi, m.angkatan, m.semester, m.status_akademik, m.ipk, m.total_sks, d.nama AS dosen_pa,
            k.id AS krs_id, k.status AS krs_status, m.boleh_krs
       FROM mahasiswa m JOIN prodi p ON p.id = m.prodi_id LEFT JOIN dosen d ON d.id = m.dosen_pa_id
       LEFT JOIN krs k ON k.mahasiswa_id = m.id AND k.tahun_akademik_id = ?
      WHERE ${lingkup.sql}
      ORDER BY m.status_akademik = 'aktif' DESC, m.angkatan DESC, m.nama`,
    [ta?.id ?? 0, ...lingkup.params],
  );
  const perhatian = (m: (typeof mhs)[number]) =>
    m.status_akademik === "aktif" && ((m.ipk !== null && Number(m.ipk) < 2.5) || !m.krs_status || m.krs_status === "ditolak");
  const aktif = mhs.filter((m) => m.status_akademik === "aktif");

  return (
    <>
      <PageHeader
        boxed
        title="Monitoring Perwalian"
        description={`${user.role === "kaprodi" ? "Mahasiswa prodi" : "Mahasiswa bimbingan"}${ta ? ` · KRS ${labelTA(ta)}` : ""}`}
      />
      <section className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Mahasiswa Aktif", aktif.length],
          ["KRS Disetujui", aktif.filter((m) => m.krs_status === "disetujui").length],
          ["Belum KRS", aktif.filter((m) => !m.krs_status || m.krs_status === "draf").length],
          ["Perlu Perhatian", mhs.filter(perhatian).length],
        ].map(([l, v]) => (
          <div key={l} className="rounded-xl border border-line bg-white px-4 py-3">
            <p className="text-[11px] font-semibold tracking-wide text-gray-600 uppercase">{l}</p>
            <p className="mt-1 text-2xl font-bold">{v}</p>
          </div>
        ))}
      </section>
      <Card>
        <CardHeader title={`${mhs.length} Mahasiswa`} />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          {mhs.length === 0 ? (
            <EmptyState>Belum ada mahasiswa.</EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead>
                  <tr className="bg-canvas text-[13px] font-semibold">
                    <th scope="col" className="px-3 py-2.5">Mahasiswa</th>
                    <th scope="col" className="px-3 py-2.5">Angkatan</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Smt</th>
                    <th scope="col" className="px-3 py-2.5 text-right">IPK</th>
                    <th scope="col" className="px-3 py-2.5 text-right">SKS Lulus</th>
                    <th scope="col" className="px-3 py-2.5">Status</th>
                    <th scope="col" className="px-3 py-2.5">KRS Semester Ini</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {mhs.map((m) => (
                    <tr key={m.id} className={perhatian(m) ? "bg-amber-50/60" : ""}>
                      <td className="px-3 py-2.5">
                        <span className="font-semibold">{m.nama}</span>
                        <span className="block text-xs text-muted">
                          {m.nim} · {m.prodi}
                          {user.role === "kaprodi" && ` · PA: ${m.dosen_pa ?? "-"}`}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">{m.angkatan}</td>
                      <td className="px-3 py-2.5 text-right">{m.semester}</td>
                      <td className={`px-3 py-2.5 text-right font-semibold ${m.ipk !== null && Number(m.ipk) < 2.5 ? "text-danger" : ""}`}>{m.ipk ?? "-"}</td>
                      <td className="px-3 py-2.5 text-right">{m.total_sks}</td>
                      <td className="px-3 py-2.5 text-xs capitalize">{m.status_akademik}</td>
                      <td className="px-3 py-2.5 text-xs">
                        {m.krs_id ? (
                          <Link href={`/staf/krs/${m.krs_id}`} className="font-semibold text-brand hover:underline">
                            {KRS[m.krs_status!]}
                          </Link>
                        ) : (
                          <span className="text-muted">Belum mengisi{!m.boleh_krs && " · terkunci keuangan"}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>
    </>
  );
}

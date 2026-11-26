import type { Metadata } from "next";
import Link from "next/link";
import { publikasiNilai } from "@/app/actions/nilai";
import { AksiForm } from "@/components/staf/form";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { dalamPeriode, getTahunAktif, labelTA } from "@/lib/akademik";
import { query } from "@/lib/db";
import { punyaIzin, requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Nilai" };

type BarisKelas = {
  id: number;
  kode: string;
  mk: string;
  kelas: string;
  prodi: string;
  dosen: string | null;
  peserta: number;
  draf: number;
  diajukan: number;
  divalidasi: number;
  dipublikasi: number;
};

const SELECT_KELAS = `SELECT kl.id, mk.kode, mk.nama AS mk, kl.nama AS kelas, p.nama AS prodi, d.nama AS dosen,
       COUNT(kd.id) AS peserta,
       SUM(n.status = 'draf') AS draf, SUM(n.status = 'diajukan') AS diajukan,
       SUM(n.status = 'divalidasi') AS divalidasi, SUM(n.status = 'dipublikasi') AS dipublikasi
  FROM kelas kl
  JOIN mata_kuliah mk ON mk.id = kl.mk_id JOIN kurikulum ku ON ku.id = mk.kurikulum_id JOIN prodi p ON p.id = ku.prodi_id
  LEFT JOIN dosen d ON d.id = kl.dosen_id
  LEFT JOIN krs_detail kd ON kd.kelas_id = kl.id AND EXISTS (SELECT 1 FROM krs k WHERE k.id = kd.krs_id AND k.status = 'disetujui')
  LEFT JOIN nilai n ON n.krs_detail_id = kd.id`;

function status(k: BarisKelas) {
  const n = (v: number | string) => Number(v ?? 0);
  if (n(k.peserta) === 0) return { label: "Belum ada peserta", warna: "text-muted" };
  if (n(k.dipublikasi) === n(k.peserta)) return { label: "Dipublikasi", warna: "text-success" };
  if (n(k.divalidasi) === n(k.peserta)) return { label: "Divalidasi", warna: "text-brand" };
  if (n(k.diajukan) === n(k.peserta)) return { label: "Menunggu validasi", warna: "text-amber-700" };
  const isi = n(k.draf) + n(k.diajukan);
  return { label: isi ? `Draf ${isi}/${k.peserta}` : "Belum diisi", warna: "text-muted" };
}

// Alur nilai: dosen input → Kaprodi/BAAK validasi → BAAK publikasi (UC-SD-16).
export default async function NilaiStafPage({ searchParams }: PageProps<"/staf/nilai">) {
  const user = await requireIzin("nilai", "R");
  const params = await searchParams;
  const ta = await getTahunAktif();
  const [bolehC, bolehA] = await Promise.all([punyaIzin(user, "nilai", "C"), punyaIzin(user, "nilai", "A")]);
  const tabs = [
    ...(bolehC && user.dosenId ? [{ v: "saya", l: "Kelas Saya" }] : []),
    ...(bolehA ? [{ v: "validasi", l: "Menunggu Validasi" }] : []),
    ...(user.role === "baak" ? [{ v: "publikasi", l: "Siap Dipublikasi" }, { v: "semua", l: "Semua Kelas" }] : []),
  ];
  const tab = tabs.find((t) => t.v === params.tab)?.v ?? tabs[0]?.v ?? "saya";

  let kelas: BarisKelas[] = [];
  if (ta) {
    const where: string[] = ["kl.tahun_akademik_id = ?"];
    const nilai: unknown[] = [ta.id];
    let having = "";
    if (tab === "saya") {
      where.push("kl.dosen_id = ?");
      nilai.push(user.dosenId ?? 0);
    } else if (tab === "validasi") {
      if (user.role === "kaprodi") {
        where.push("p.kaprodi_id = ?");
        nilai.push(user.dosenId ?? 0);
      }
      having = "HAVING peserta > 0 AND diajukan = peserta";
    } else if (tab === "publikasi") {
      having = "HAVING peserta > 0 AND divalidasi = peserta";
    }
    kelas = await query<BarisKelas>(`${SELECT_KELAS} WHERE ${where.join(" AND ")} GROUP BY kl.id ${having} ORDER BY p.nama, mk.kode, kl.nama`, nilai);
  }

  return (
    <>
      <PageHeader
        boxed
        title="Nilai"
        description={ta ? `${labelTA(ta)} · Periode input nilai ${dalamPeriode(ta, "nilai") ? "dibuka" : "ditutup"}` : "Belum ada semester aktif"}
      />
      <Card>
        <nav aria-label="Tab nilai" className="flex flex-wrap gap-2 border-b border-line p-4 sm:px-5">
          {tabs.map((t) => (
            <Link
              key={t.v}
              href={`?tab=${t.v}`}
              aria-current={tab === t.v ? "page" : undefined}
              className={`rounded-full border px-3 py-1 text-[13px] font-semibold ${tab === t.v ? "border-brand bg-brand text-white" : "border-line hover:bg-canvas"}`}
            >
              {t.l}
            </Link>
          ))}
        </nav>
        <CardHeader
          title={`${kelas.length} Kelas`}
          action={
            tab === "publikasi" && kelas.length > 0 ? (
              <AksiForm id="publikasi-nilai" action={publikasiNilai} tombol="Publikasikan yang dicentang" konfirmasi="Publikasikan nilai? Nilai akan terkunci dan tampil di KHS.">
                {null}
              </AksiForm>
            ) : undefined
          }
        />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          {kelas.length === 0 ? (
            <EmptyState>Tidak ada kelas pada tab ini.</EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead>
                  <tr className="bg-canvas text-[13px] font-semibold">
                    {tab === "publikasi" && <th scope="col" className="w-8 px-3 py-2.5"><span className="sr-only">Pilih</span></th>}
                    <th scope="col" className="px-3 py-2.5">Mata Kuliah</th>
                    <th scope="col" className="px-3 py-2.5">Dosen</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Peserta</th>
                    <th scope="col" className="px-3 py-2.5">Status Nilai</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {kelas.map((k) => {
                    const s = status(k);
                    return (
                      <tr key={k.id}>
                        {tab === "publikasi" && (
                          <td className="px-3 py-2.5">
                            <input type="checkbox" name="kelas_id" value={k.id} form="publikasi-nilai" defaultChecked aria-label={`Pilih ${k.kode} ${k.kelas}`} className="size-4 accent-brand" />
                          </td>
                        )}
                        <td className="px-3 py-2.5">
                          <span className="font-semibold">{k.mk}</span>
                          <span className="block text-xs text-muted">{k.kode} · kelas {k.kelas} · {k.prodi}</span>
                        </td>
                        <td className="px-3 py-2.5 text-xs">{k.dosen ?? "-"}</td>
                        <td className="px-3 py-2.5 text-right">{k.peserta}</td>
                        <td className={`px-3 py-2.5 text-[11px] font-bold uppercase ${s.warna}`}>{s.label}</td>
                        <td className="px-3 py-2.5 text-right">
                          <Link href={`/staf/nilai/${k.id}`} className="text-[13px] font-semibold text-brand hover:underline">
                            {tab === "saya" ? "Input Nilai" : "Buka"}
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>
    </>
  );
}

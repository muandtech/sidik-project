import type { Metadata } from "next";
import Link from "next/link";
import { prosesKrs } from "@/app/actions/krs";
import { AksiForm, Field, inputClass } from "@/components/staf/form";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { getDaftarTahunAkademik, labelTA } from "@/lib/akademik";
import { query } from "@/lib/db";
import { formatTanggal } from "@/lib/format";
import { lingkupKrs } from "@/lib/krs-staf";
import { punyaIzin, requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "KRS" };

const STATUS = { diajukan: "Menunggu PA", disetujui: "Disetujui", ditolak: "Ditolak", draf: "Draf" } as const;
const WARNA = { diajukan: "text-amber-700", disetujui: "text-success", ditolak: "text-danger", draf: "text-muted" } as const;

function satu(v: string | string[] | undefined) {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

// SD-S2-10: daftar KRS menunggu persetujuan, setujui/tolak, persetujuan massal.
export default async function KrsStafPage({ searchParams }: PageProps<"/staf/krs">) {
  const user = await requireIzin("krs", "R");
  const params = await searchParams;
  const bolehA = await punyaIzin(user, "krs", "A");
  const daftarTA = await getDaftarTahunAkademik();
  const ta = daftarTA.find((t) => String(t.id) === satu(params.ta)) ?? daftarTA.find((t) => t.aktif) ?? daftarTA[0];
  const status = satu(params.status) in STATUS ? (satu(params.status) as keyof typeof STATUS) : "status" in params ? "" : bolehA ? "diajukan" : "";
  const lingkup = lingkupKrs(user);

  const krs = ta
    ? await query<{
        id: number;
        nim: string;
        nama: string;
        prodi: string;
        semester_ke: number;
        status: keyof typeof STATUS;
        maks_sks: number;
        sks: number;
        mk: number;
        diajukan_at: string | null;
        ipk: string | null;
      }>(
        `SELECT k.id, m.nim, m.nama, p.nama AS prodi, k.semester_ke, k.status, k.maks_sks, m.ipk, k.diajukan_at,
                (SELECT COALESCE(SUM(mk.sks),0) FROM krs_detail kd JOIN kelas kl ON kl.id = kd.kelas_id JOIN mata_kuliah mk ON mk.id = kl.mk_id WHERE kd.krs_id = k.id) AS sks,
                (SELECT COUNT(*) FROM krs_detail kd WHERE kd.krs_id = k.id) AS mk
           FROM krs k JOIN mahasiswa m ON m.id = k.mahasiswa_id JOIN prodi p ON p.id = m.prodi_id
          WHERE k.tahun_akademik_id = ? AND ${lingkup.sql} ${status ? "AND k.status = ?" : ""}
          ORDER BY k.status = 'diajukan' DESC, k.diajukan_at, m.nama`,
        [ta.id, ...lingkup.params, ...(status ? [status] : [])],
      )
    : [];
  // Usulan tambah/batal tampil terpisah karena KRS-nya tetap berstatus disetujui.
  const perubahan = ta
    ? await query<{ id: number; krs_id: number; nim: string; nama: string; prodi: string; diajukan_at: string }>(
        `SELECT pr.id, k.id AS krs_id, m.nim, m.nama, p.nama AS prodi, pr.diajukan_at
           FROM krs_perubahan pr JOIN krs k ON k.id = pr.krs_id JOIN mahasiswa m ON m.id = k.mahasiswa_id JOIN prodi p ON p.id = m.prodi_id
          WHERE pr.status = 'diajukan' AND k.tahun_akademik_id = ? AND ${lingkup.sql}
          ORDER BY pr.diajukan_at`,
        [ta.id, ...lingkup.params],
      )
    : [];
  const bisaMassal = bolehA && krs.some((k) => k.status === "diajukan");

  return (
    <>
      <PageHeader
        boxed
        title={user.role === "dosen" ? "KRS Mahasiswa Bimbingan" : user.role === "kaprodi" ? "KRS Prodi" : "KRS Mahasiswa"}
        description="Tinjau KRS yang diajukan. Persetujuan mengirim peserta kelas ke E-Learning; penolakan melepas kursi kelas."
      />
      {perubahan.length > 0 && (
        <Card className="mb-5">
          <CardHeader title={`${perubahan.length} Perubahan KRS Menunggu Persetujuan Kaprodi`} />
          <ul className="divide-y divide-line p-4 pt-2 text-sm sm:p-5 sm:pt-2">
            {perubahan.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span>
                  <span className="font-semibold">{p.nama}</span>
                  <span className="block text-xs text-muted">
                    {p.nim} · {p.prodi} · diajukan {formatTanggal(p.diajukan_at, true)}
                  </span>
                </span>
                <Link href={`/staf/krs/${p.krs_id}`} className="text-[13px] font-semibold text-brand hover:underline">
                  {user.role === "kaprodi" ? "Tinjau" : "Detail"}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card>
        <form method="get" className="grid gap-3 border-b border-line p-4 sm:grid-cols-[1fr_1fr_auto] sm:p-5">
          <Field label="Tahun akademik" htmlFor="f-ta">
            <select id="f-ta" name="ta" defaultValue={ta?.id} className={inputClass}>
              {daftarTA.map((t) => (
                <option key={t.id} value={t.id}>{labelTA(t)}{t.aktif ? " (aktif)" : ""}</option>
              ))}
            </select>
          </Field>
          <Field label="Status" htmlFor="f-status">
            <select id="f-status" name="status" defaultValue={status} className={inputClass}>
              <option value="">Semua status</option>
              {Object.entries(STATUS).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </Field>
          <div className="flex items-end">
            <button type="submit" className="rounded-md border border-brand bg-brand px-4 py-2 text-[13px] font-semibold text-white hover:bg-brand-dark">
              Terapkan
            </button>
          </div>
        </form>
        <CardHeader
          title={`${krs.length} KRS`}
          action={
            bisaMassal ? (
              <AksiForm id="krs-massal" action={prosesKrs} tombol="Setujui yang dicentang" konfirmasi="Setujui semua KRS yang dicentang?">
                <input type="hidden" name="keputusan" value="setuju" />
              </AksiForm>
            ) : undefined
          }
        />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          {krs.length === 0 ? (
            <EmptyState>{status === "diajukan" ? "Tidak ada KRS yang menunggu persetujuan." : "Tidak ada KRS untuk filter ini."}</EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="bg-canvas text-[13px] font-semibold">
                    {bisaMassal && <th scope="col" className="w-8 px-3 py-2.5"><span className="sr-only">Pilih</span></th>}
                    <th scope="col" className="px-3 py-2.5">Mahasiswa</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Smt</th>
                    <th scope="col" className="px-3 py-2.5 text-right">IPK</th>
                    <th scope="col" className="px-3 py-2.5 text-right">SKS / Maks</th>
                    <th scope="col" className="px-3 py-2.5">Status</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {krs.map((k) => (
                    <tr key={k.id}>
                      {bisaMassal && (
                        <td className="px-3 py-2.5">
                          {k.status === "diajukan" && (
                            <input type="checkbox" name="krs_id" value={k.id} form="krs-massal" aria-label={`Pilih KRS ${k.nama}`} className="size-4 accent-brand" />
                          )}
                        </td>
                      )}
                      <td className="px-3 py-2.5">
                        <span className="font-semibold">{k.nama}</span>
                        <span className="block text-xs text-muted">
                          {k.nim} · {k.prodi}
                          {k.diajukan_at && ` · diajukan ${formatTanggal(k.diajukan_at, true)}`}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right">{k.semester_ke}</td>
                      <td className="px-3 py-2.5 text-right">{k.ipk ?? "-"}</td>
                      <td className={`px-3 py-2.5 text-right ${k.sks > k.maks_sks ? "font-semibold text-danger" : ""}`}>
                        {k.sks} / {k.maks_sks}
                      </td>
                      <td className={`px-3 py-2.5 text-[11px] font-bold uppercase ${WARNA[k.status]}`}>{STATUS[k.status]}</td>
                      <td className="px-3 py-2.5 text-right">
                        <Link href={`/staf/krs/${k.id}`} className="text-[13px] font-semibold text-brand hover:underline">
                          {k.status === "diajukan" && bolehA ? "Tinjau" : "Detail"}
                        </Link>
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

import type { Metadata } from "next";
import Link from "next/link";
import { hapusSoal } from "@/app/actions/kuis";
import { AksiForm } from "@/components/form";
import { FormSoal } from "@/components/form-soal";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { query } from "@/lib/db";
import { opsiSoal } from "@/lib/kuis";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Bank Soal" };

const TIPE = { pg: "Pilihan ganda", bs: "Benar/salah", isian: "Isian", esai: "Esai" } as const;

// FR-EL-18: bank soal per mata kuliah, dipakai ulang lintas semester.
export default async function BankSoalPage({ searchParams }: PageProps<"/bank-soal">) {
  const user = await requireUser("dosen", "kaprodi");
  const mk = await query<{ kode_mk: string; nama_mk: string }>(
    "SELECT DISTINCT c.kode_mk, c.nama_mk FROM courses c JOIN course_teacher ct ON ct.course_id = c.id WHERE ct.sidik_user_id = ? ORDER BY c.kode_mk",
    [user.sidikUserId],
  );
  const { mk: dipilih } = await searchParams;
  const pilih = mk.find((m) => m.kode_mk === dipilih) ?? mk[0];
  const soal = pilih
    ? await query<{ id: number; tipe: keyof typeof TIPE; teks: string; opsi: string | null; kunci: string | null; skor: string; dipakai: number }>(
        "SELECT id, tipe, teks, opsi, kunci, skor, (SELECT COUNT(*) FROM kuis_soal WHERE soal_id = bank_soal.id) AS dipakai FROM bank_soal WHERE kode_mk = ? ORDER BY id DESC",
        [pilih.kode_mk],
      )
    : [];
  return (
    <>
      <PageHeader boxed title="Bank Soal" description="Soal disimpan per mata kuliah dan dapat dipakai di kuis/ujian semester mana pun." />
      {!pilih ? <EmptyState>Anda belum mengampu kelas.</EmptyState> : (
        <>
          <nav aria-label="Mata kuliah" className="mb-4 flex flex-wrap gap-2">
            {mk.map((m) => (
              <Link key={m.kode_mk} href={`?mk=${m.kode_mk}`} aria-current={m.kode_mk === pilih.kode_mk ? "page" : undefined} className={`rounded-full border px-3 py-1 text-[13px] font-semibold ${m.kode_mk === pilih.kode_mk ? "border-campus bg-campus text-white" : "border-line bg-white hover:bg-canvas"}`}>
                {m.kode_mk} {m.nama_mk}
              </Link>
            ))}
          </nav>
          <Card className="mb-5">
            <CardHeader title="Tambah Soal" />
            <div className="p-4 pt-2 sm:p-5 sm:pt-2"><FormSoal kodeMk={pilih.kode_mk} /></div>
          </Card>
          <Card>
            <CardHeader title={`${soal.length} Soal ${pilih.kode_mk}`} />
            <ul className="divide-y divide-line">
              {soal.length === 0 && <li className="p-5"><EmptyState>Belum ada soal.</EmptyState></li>}
              {soal.map((s, i) => (
                <li key={s.id} className="px-4 py-3 text-sm sm:px-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-muted">#{soal.length - i} · {TIPE[s.tipe]} · skor {Number(s.skor)}{s.dipakai ? ` · dipakai di ${s.dipakai} kuis` : ""}</p>
                      <p className="whitespace-pre-line">{s.teks}</p>
                      {s.tipe === "pg" && (
                        <ol className="mt-1 list-[upper-alpha] pl-6 text-[13px]">
                          {opsiSoal(s).map((o, j) => <li key={j} className={String(j) === s.kunci ? "font-semibold text-success" : ""}>{o}</li>)}
                        </ol>
                      )}
                      {(s.tipe === "bs" || s.tipe === "isian") && <p className="text-[13px] text-success">Kunci: {s.kunci}</p>}
                    </div>
                    <div className="flex items-start gap-3">
                      <details>
                        <summary className="cursor-pointer text-[13px] font-semibold text-campus">Ubah</summary>
                        <div className="mt-2 w-[min(90vw,520px)]"><FormSoal kodeMk={pilih.kode_mk} soal={{ ...s, opsi: opsiSoal(s) }} /></div>
                      </details>
                      {!s.dipakai && (
                        <AksiForm action={hapusSoal} tombol="Hapus" varian="bahaya" konfirmasi="Hapus soal ini?" className="[&_button]:px-2 [&_button]:py-0.5 [&_button]:text-xs">
                          <input type="hidden" name="id" value={s.id} />
                        </AksiForm>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </>
  );
}

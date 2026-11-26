import type { Metadata } from "next";
import { FileText, Link2, Video } from "lucide-react";
import { hapusMateri, tambahMateri, ubahPertemuan } from "@/app/actions/materi";
import { AksiForm, Field, inputClass } from "@/components/form";
import { Card } from "@/components/ui";
import { aksesKelas } from "@/lib/akses";
import { query } from "@/lib/db";
import { formatTanggal, formatTanggalPanjang } from "@/lib/format";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Pertemuan & Materi" };

type Pertemuan = { id: number; ke: number; tanggal: string | null; topik: string | null; link_virtual: string | null };
type Materi = { id: number; pertemuan_id: number; judul: string; tipe: "berkas" | "tautan" | "teks"; isi: string | null; berkas_nama: string | null; ukuran_kb: number | null; publish_at: string; terbit: number };

// FR-EL-03/17: 16 pertemuan default, materi per pertemuan, tautan kelas virtual.
export default async function PertemuanPage({ params }: PageProps<"/kelas/[id]">) {
  const user = await requireUser();
  const { course, peran } = await aksesKelas(user, Number((await params).id));
  const dosen = peran === "dosen";
  const [pertemuan, materi] = await Promise.all([
    query<Pertemuan>("SELECT id, ke, tanggal, topik, link_virtual FROM pertemuan WHERE course_id = ? ORDER BY ke", [course.id]),
    query<Materi>(
      `SELECT m.id, m.pertemuan_id, m.judul, m.tipe, m.isi, m.berkas_nama, m.ukuran_kb, m.publish_at, m.publish_at <= NOW() AS terbit
         FROM materi m JOIN pertemuan p ON p.id = m.pertemuan_id WHERE p.course_id = ? ${dosen ? "" : "AND m.publish_at <= NOW()"} ORDER BY m.publish_at, m.id`,
      [course.id],
    ),
  ]);
  return (
    <div className="space-y-3">
      {pertemuan.map((p) => {
        const isi = materi.filter((m) => m.pertemuan_id === p.id);
        return (
          <Card key={p.id} className="scroll-mt-4">
            <details open={isi.length > 0 || Boolean(p.link_virtual)} id={`p${p.ke}`}>
              <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 sm:px-5">
                <span className="font-bold">Pertemuan {p.ke}</span>
                {p.topik && <span className="text-sm">{p.topik}</span>}
                <span className="ml-auto text-xs text-muted">{p.tanggal ? formatTanggalPanjang(p.tanggal) : ""} · {isi.length} materi</span>
              </summary>
              <div className="space-y-3 border-t border-line px-4 py-3 sm:px-5">
                {p.link_virtual && (
                  <a href={p.link_virtual} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-md bg-green-50 px-3 py-1.5 text-[13px] font-semibold text-campus hover:underline">
                    <Video className="size-4" aria-hidden /> Masuk kelas virtual
                  </a>
                )}
                {isi.length === 0 && !p.link_virtual && <p className="text-sm text-muted">Belum ada materi.</p>}
                <ul className="space-y-2">
                  {isi.map((m) => (
                    <li key={m.id} className="rounded-md border border-line px-3 py-2 text-sm">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <span className="flex items-start gap-2">
                          {m.tipe === "tautan" ? <Link2 className="mt-0.5 size-4 text-campus" aria-hidden /> : <FileText className="mt-0.5 size-4 text-campus" aria-hidden />}
                          <span>
                            {m.tipe === "berkas" ? (
                              <a href={`/api/berkas/materi/${m.id}`} target="_blank" rel="noopener" className="font-semibold hover:text-campus hover:underline">{m.judul}</a>
                            ) : m.tipe === "tautan" ? (
                              <a href={m.isi!} target="_blank" rel="noopener noreferrer" className="font-semibold hover:text-campus hover:underline">{m.judul}</a>
                            ) : (
                              <span className="font-semibold">{m.judul}</span>
                            )}
                            <span className="block text-xs text-muted">
                              {m.tipe === "berkas" ? `${m.berkas_nama} · ${m.ukuran_kb} KB` : m.tipe === "tautan" ? m.isi : "Teks"}
                              {!m.terbit && ` · terbit ${formatTanggal(m.publish_at, true)}`}
                            </span>
                          </span>
                        </span>
                        {dosen && (
                          <AksiForm action={hapusMateri} tombol="Hapus" varian="bahaya" konfirmasi="Hapus materi ini?" className="[&_button]:px-2 [&_button]:py-0.5 [&_button]:text-xs">
                            <input type="hidden" name="id" value={m.id} />
                          </AksiForm>
                        )}
                      </div>
                      {m.tipe === "teks" && <p className="mt-2 text-[13px] whitespace-pre-line text-gray-700">{m.isi}</p>}
                    </li>
                  ))}
                </ul>
                {dosen && course.status === "aktif" && (
                  <div className="grid gap-3 lg:grid-cols-2">
                    <details className="rounded-md border border-dashed border-line p-3">
                      <summary className="cursor-pointer text-[13px] font-semibold text-campus">+ Tambah materi</summary>
                      <AksiForm action={tambahMateri} tombol="Simpan Materi" className="mt-2" resetSukses>
                        <input type="hidden" name="pertemuan_id" value={p.id} />
                        <Field label="Judul" htmlFor={`m-j-${p.id}`}><input id={`m-j-${p.id}`} name="judul" required maxLength={160} className={inputClass} /></Field>
                        <Field label="Tipe" htmlFor={`m-t-${p.id}`}>
                          <select id={`m-t-${p.id}`} name="tipe" className={inputClass}><option value="berkas">Berkas (PDF/PPT/DOC/…)</option><option value="tautan">Tautan (video/situs)</option><option value="teks">Teks</option></select>
                        </Field>
                        <Field label="Berkas (untuk tipe berkas)" htmlFor={`m-f-${p.id}`}><input id={`m-f-${p.id}`} type="file" name="berkas" className="text-sm" /></Field>
                        <Field label="Tautan atau teks (untuk tipe tautan/teks)" htmlFor={`m-i-${p.id}`}><textarea id={`m-i-${p.id}`} name="isi" rows={3} className={inputClass} /></Field>
                        <Field label="Jadwal terbit (opsional)" htmlFor={`m-p-${p.id}`}><input id={`m-p-${p.id}`} type="datetime-local" name="publish_at" className={inputClass} /></Field>
                      </AksiForm>
                    </details>
                    <details className="rounded-md border border-dashed border-line p-3">
                      <summary className="cursor-pointer text-[13px] font-semibold text-campus">Atur pertemuan</summary>
                      <AksiForm action={ubahPertemuan} tombol="Simpan" className="mt-2">
                        <input type="hidden" name="id" value={p.id} />
                        <Field label="Topik" htmlFor={`p-t-${p.id}`}><input id={`p-t-${p.id}`} name="topik" defaultValue={p.topik ?? ""} maxLength={160} className={inputClass} /></Field>
                        <Field label="Tanggal" htmlFor={`p-d-${p.id}`}><input id={`p-d-${p.id}`} type="date" name="tanggal" defaultValue={p.tanggal?.slice(0, 10) ?? ""} className={inputClass} /></Field>
                        <Field label="Tautan Zoom/Google Meet" htmlFor={`p-l-${p.id}`}><input id={`p-l-${p.id}`} name="link_virtual" type="url" defaultValue={p.link_virtual ?? ""} placeholder="https://meet.google.com/…" className={inputClass} /></Field>
                      </AksiForm>
                    </details>
                  </div>
                )}
              </div>
            </details>
          </Card>
        );
      })}
    </div>
  );
}

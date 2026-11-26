import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { kumpulkanTugas, nilaiTugas } from "@/app/actions/tugas";
import { AksiForm, Field, inputClass } from "@/components/form";
import { FormTugas } from "@/components/form-tugas";
import { Card, CardHeader, EmptyState } from "@/components/ui";
import { aksesKelas } from "@/lib/akses";
import { query, queryOne } from "@/lib/db";
import { formatTanggal } from "@/lib/format";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Detail Tugas" };

type Sub = { id: number; sidik_user_id: number; nim: string; nama: string; berkas: string | null; berkas_nama: string | null; teks: string | null; versi: number; submitted_at: string; terlambat: number; nilai: string | null; feedback: string | null };

export default async function DetailTugasPage({ params }: PageProps<"/kelas/[id]/tugas/[tid]">) {
  const user = await requireUser();
  const p = await params;
  const { course, peran } = await aksesKelas(user, Number(p.id));
  const t = await queryOne<{ id: number; judul: string; deskripsi: string; tenggat: string; lewat: number; terima_terlambat: number; tipe_berkas: string; maks_mb: number; bobot: number; pertemuan_id: number | null; lampiran: string | null; lampiran_nama: string | null }>(
    "SELECT *, tenggat < NOW() AS lewat FROM tugas WHERE id = ? AND course_id = ?",
    [Number(p.tid), course.id],
  );
  if (!t) notFound();
  const subs = await query<Sub & { status_peserta: string | null }>(
    `SELECT s.id, s.sidik_user_id, e.nim, e.nama, s.berkas, s.berkas_nama, s.teks, s.versi, s.submitted_at, s.terlambat, s.nilai, s.feedback, e.status AS status_peserta
       FROM submission s LEFT JOIN enrollment e ON e.course_id = ? AND e.sidik_user_id = s.sidik_user_id
      WHERE s.tugas_id = ? ${peran === "mahasiswa" ? "AND s.sidik_user_id = ?" : ""} ORDER BY s.nilai IS NOT NULL, s.submitted_at`,
    peran === "mahasiswa" ? [course.id, t.id, user.sidikUserId] : [course.id, t.id],
  );
  const belum = peran !== "mahasiswa"
    ? await query<{ nim: string; nama: string }>("SELECT nim, nama FROM enrollment e WHERE course_id = ? AND status = 'aktif' AND NOT EXISTS (SELECT 1 FROM submission s WHERE s.tugas_id = ? AND s.sidik_user_id = e.sidik_user_id) ORDER BY nim", [course.id, t.id])
    : [];
  const saya = peran === "mahasiswa" ? subs[0] : undefined;
  const pertemuan = peran === "dosen" ? await query<{ id: number; ke: number }>("SELECT id, ke FROM pertemuan WHERE course_id = ? ORDER BY ke", [course.id]) : [];

  return (
    <>
      <Card className="mb-5 p-4 sm:p-5">
        <h2 className="text-lg font-bold">{t.judul}</h2>
        <p className="text-xs text-muted">
          Tenggat {formatTanggal(t.tenggat, true)} · {t.terima_terlambat ? "terlambat diterima & ditandai" : "terlambat ditolak"} · berkas {t.tipe_berkas} maks {t.maks_mb} MB · bobot {t.bobot}
        </p>
        <p className="mt-3 text-sm whitespace-pre-line">{t.deskripsi}</p>
        {t.lampiran && <a href={`/api/berkas/tugas/${t.id}`} className="mt-2 inline-block text-[13px] font-semibold text-campus hover:underline">Lampiran: {t.lampiran_nama}</a>}
        {peran === "dosen" && (
          <details className="mt-4 border-t border-line pt-3">
            <summary className="cursor-pointer text-[13px] font-semibold text-campus">Ubah tugas</summary>
            <div className="mt-3"><FormTugas courseId={course.id} pertemuan={pertemuan} tugas={t} /></div>
          </details>
        )}
      </Card>

      {peran === "mahasiswa" && (
        <Card>
          <CardHeader title="Pengumpulan Saya" />
          <div className="space-y-3 p-4 pt-2 sm:p-5 sm:pt-2">
            {saya && (
              <div className="rounded-md bg-canvas p-3 text-sm">
                <p>Dikumpulkan {formatTanggal(saya.submitted_at, true)} (versi {saya.versi}){saya.terlambat ? " · terlambat" : ""}</p>
                {saya.berkas && <a href={`/api/berkas/submission/${saya.id}`} className="font-semibold text-campus hover:underline">{saya.berkas_nama}</a>}
                {saya.teks && <p className="mt-1 whitespace-pre-line">{saya.teks}</p>}
                {saya.nilai !== null && <p className="mt-2 font-bold text-success">Nilai: {Number(saya.nilai)}{saya.feedback && <span className="block font-normal text-ink">Feedback: {saya.feedback}</span>}</p>}
              </div>
            )}
            {saya?.nilai == null && !(t.lewat && !t.terima_terlambat) && !course.nilai_terkunci && (
              <AksiForm action={kumpulkanTugas} tombol={saya ? "Kumpulkan Ulang" : "Kumpulkan"} resetSukses>
                <input type="hidden" name="tugas_id" value={t.id} />
                <Field label={`Berkas (${t.tipe_berkas}, maks ${t.maks_mb} MB)`} htmlFor="sub-berkas"><input id="sub-berkas" type="file" name="berkas" accept={t.tipe_berkas.split(",").map((e) => `.${e}`).join(",")} className="text-sm" /></Field>
                <Field label="Jawaban teks (opsional)" htmlFor="sub-teks"><textarea id="sub-teks" name="teks" rows={4} defaultValue={saya?.teks ?? ""} className={inputClass} /></Field>
              </AksiForm>
            )}
            {t.lewat && !t.terima_terlambat && !saya && <EmptyState>Tenggat sudah lewat; tugas ini tidak menerima pengumpulan terlambat.</EmptyState>}
          </div>
        </Card>
      )}

      {peran !== "mahasiswa" && (
        <Card>
          <CardHeader title={`Pengumpulan (${subs.length})`} />
          <div className="p-4 pt-2 sm:p-5 sm:pt-2">
            {subs.length === 0 ? <EmptyState>Belum ada pengumpulan.</EmptyState> : (
              <ul className="divide-y divide-line">
                {subs.map((s) => (
                  <li key={s.id} className="grid gap-3 py-3 md:grid-cols-[1fr_320px]">
                    <div className="text-sm">
                      <p className="font-semibold">{s.nama ?? "-"} <span className="text-xs font-normal text-muted">{s.nim}{s.status_peserta === "nonaktif" && " · batal KRS"}</span></p>
                      <p className="text-xs text-muted">{formatTanggal(s.submitted_at, true)} · versi {s.versi}{s.terlambat ? <span className="font-semibold text-danger"> · terlambat</span> : ""}</p>
                      {s.berkas && <a href={`/api/berkas/submission/${s.id}`} className="text-[13px] font-semibold text-campus hover:underline">{s.berkas_nama}</a>}
                      {s.teks && <p className="mt-1 text-[13px] whitespace-pre-line text-gray-700">{s.teks}</p>}
                    </div>
                    {peran === "dosen" ? (
                      <AksiForm action={nilaiTugas} tombol={s.nilai === null ? "Simpan Nilai" : "Perbarui Nilai"}>
                        <input type="hidden" name="id" value={s.id} />
                        <div className="grid grid-cols-[80px_1fr] gap-2">
                          <input aria-label={`Nilai ${s.nama}`} name="nilai" inputMode="decimal" required defaultValue={s.nilai === null ? "" : Number(s.nilai)} placeholder="0–100" className={inputClass} />
                          <input aria-label={`Feedback ${s.nama}`} name="feedback" defaultValue={s.feedback ?? ""} placeholder="Feedback" className={inputClass} />
                        </div>
                      </AksiForm>
                    ) : (
                      <p className="text-sm">{s.nilai !== null ? `Nilai ${Number(s.nilai)}` : "Belum dinilai"}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {belum.length > 0 && <p className="mt-3 text-xs text-muted">Belum mengumpulkan ({belum.length}): {belum.map((b) => b.nama).join(", ")}</p>}
          </div>
        </Card>
      )}
    </>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { aturSoalKuis, mulaiKuis, nilaiEsai, publikasiKuis } from "@/app/actions/kuis";
import { AksiForm, inputClass, tombolUtama } from "@/components/form";
import { FormKuis } from "@/components/form-kuis";
import { Card, CardHeader, EmptyState } from "@/components/ui";
import { aksesKelas } from "@/lib/akses";
import { query, queryOne } from "@/lib/db";
import { formatTanggal } from "@/lib/format";
import { opsiSoal, type Soal } from "@/lib/kuis";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Kuis" };

const GALAT: Record<string, string> = {
  jadwal: "Kuis belum dibuka atau sudah ditutup.",
  percobaan: "Jumlah percobaan sudah habis.",
  presensi: "Kehadiran Anda belum memenuhi syarat minimal untuk mengikuti ujian ini.",
};

export default async function DetailKuisPage({ params, searchParams }: PageProps<"/kelas/[id]/kuis/[kid]">) {
  const user = await requireUser();
  const p = await params;
  const { galat } = await searchParams;
  const { course, peran } = await aksesKelas(user, Number(p.id));
  const k = await queryOne<{ id: number; judul: string; jenis: string; buka_at: string; tutup_at: string; durasi_menit: number; acak: number; maks_percobaan: number; syarat_presensi: number; dipublikasi: number; buka: number; tutup: number }>(
    "SELECT *, buka_at <= NOW() AS buka, tutup_at > NOW() AS tutup FROM kuis WHERE id = ? AND course_id = ?",
    [Number(p.kid), course.id],
  );
  if (!k || (peran === "mahasiswa" && !k.dipublikasi)) notFound();
  const terpasang = await query<Soal & { urutan: number }>("SELECT b.id, b.tipe, b.teks, b.opsi, b.kunci, b.skor, ks.urutan FROM kuis_soal ks JOIN bank_soal b ON b.id = ks.soal_id WHERE ks.kuis_id = ? ORDER BY ks.urutan", [k.id]);
  const attempts = await query<{ id: number; sidik_user_id: number; nama: string | null; nim: string | null; ke: number; mulai_at: string; selesai_at: string | null; status: string; nilai: string | null; jawaban: string | null; nilai_esai: string | null }>(
    `SELECT a.id, a.sidik_user_id, e.nama, e.nim, a.ke, a.mulai_at, a.selesai_at, a.status, a.nilai, a.jawaban, a.nilai_esai
       FROM attempt a LEFT JOIN enrollment e ON e.course_id = ? AND e.sidik_user_id = a.sidik_user_id
      WHERE a.kuis_id = ? ${peran === "mahasiswa" ? "AND a.sidik_user_id = ?" : ""} ORDER BY a.status = 'selesai' DESC, e.nim, a.ke`,
    peran === "mahasiswa" ? [course.id, k.id, user.sidikUserId] : [course.id, k.id],
  );
  const total = terpasang.reduce((n, s) => n + Number(s.skor), 0);
  const esaiSoal = terpasang.filter((s) => s.tipe === "esai");

  return (
    <>
      <Card className="mb-5 p-4 sm:p-5">
        <h2 className="text-lg font-bold">{k.judul} <span className="ml-1 rounded bg-green-50 px-1.5 text-[11px] font-bold text-campus uppercase">{k.jenis}</span></h2>
        <p className="text-sm text-muted">
          {formatTanggal(k.buka_at, true)} – {formatTanggal(k.tutup_at, true)} · {k.durasi_menit} menit · {terpasang.length} soal ({total} poin) · maks {k.maks_percobaan} percobaan
          {k.acak ? " · soal diacak" : ""}{k.syarat_presensi ? " · wajib presensi minimal" : ""}
        </p>
        {typeof galat === "string" && GALAT[galat] && <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-danger">{GALAT[galat]}</p>}
        {peran === "mahasiswa" && (
          <form action={mulaiKuis} className="mt-4">
            <input type="hidden" name="kuis_id" value={k.id} />
            <button type="submit" disabled={!k.buka || !k.tutup} className={tombolUtama.replace("bg-brand", "bg-campus").replace("border-brand", "border-campus")}>
              {attempts.some((a) => a.status === "berlangsung") ? "Lanjutkan Mengerjakan" : !k.buka ? "Belum dibuka" : !k.tutup ? "Sudah ditutup" : "Mulai Kerjakan"}
            </button>
            <p className="mt-1 text-xs text-muted">Waktu dihitung server sejak mulai; jawaban tersimpan otomatis dan dikumpulkan saat waktu habis.</p>
          </form>
        )}
        {peran === "dosen" && (
          <div className="mt-4 flex flex-wrap gap-3">
            <AksiForm action={publikasiKuis} tombol={k.dipublikasi ? "Sembunyikan" : "Publikasikan"} varian={k.dipublikasi ? "biasa" : "utama"}>
              <input type="hidden" name="kuis_id" value={k.id} />
              <input type="hidden" name="dipublikasi" value={k.dipublikasi ? "0" : "1"} />
            </AksiForm>
            <details className="w-full">
              <summary className="cursor-pointer text-[13px] font-semibold text-campus">Ubah pengaturan</summary>
              <div className="mt-3"><FormKuis courseId={course.id} kuis={k} /></div>
            </details>
          </div>
        )}
      </Card>

      {peran === "dosen" && <PilihSoal kuisId={k.id} kodeMk={course.kode_mk} terpasang={terpasang.map((s) => s.id)} terkunci={attempts.length > 0} />}

      <Card>
        <CardHeader title={peran === "mahasiswa" ? "Hasil Saya" : `Percobaan (${attempts.length})`} />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          {attempts.length === 0 ? <EmptyState>Belum ada percobaan.</EmptyState> : (
            <ul className="divide-y divide-line text-sm">
              {attempts.map((a) => {
                const jawaban = (a.jawaban ? JSON.parse(a.jawaban) : {}) as Record<string, string>;
                const esai = (a.nilai_esai ? JSON.parse(a.nilai_esai) : {}) as Record<string, number>;
                return (
                  <li key={a.id} className="py-3">
                    <p>
                      {peran !== "mahasiswa" && <span className="font-semibold">{a.nama ?? "-"} <span className="text-xs font-normal text-muted">{a.nim}</span> · </span>}
                      Percobaan {a.ke} · mulai {formatTanggal(a.mulai_at, true)}
                      {a.selesai_at && ` · selesai ${formatTanggal(a.selesai_at, true)}`} ·{" "}
                      <span className={a.status === "dinilai" ? "font-bold text-success" : "text-amber-700"}>
                        {a.status === "dinilai" ? `Nilai ${Number(a.nilai)}` : a.status === "selesai" ? "menunggu penilaian esai" : "sedang dikerjakan"}
                      </span>
                    </p>
                    {peran === "dosen" && a.status !== "berlangsung" && esaiSoal.length > 0 && (
                      <details className="mt-2">
                        <summary className="cursor-pointer text-[13px] font-semibold text-campus">Nilai esai</summary>
                        <AksiForm action={nilaiEsai} tombol="Simpan Skor Esai" className="mt-2">
                          <input type="hidden" name="attempt_id" value={a.id} />
                          {esaiSoal.map((s) => (
                            <div key={s.id} className="rounded-md border border-line p-2">
                              <p className="text-xs text-muted">{s.teks}</p>
                              <p className="mt-1 text-[13px] whitespace-pre-line">{jawaban[s.id] || <em className="text-muted">tidak dijawab</em>}</p>
                              <label className="mt-1 flex items-center gap-2 text-xs">
                                Skor (maks {Number(s.skor)})
                                <input name={`esai_${s.id}`} inputMode="decimal" defaultValue={esai[s.id] ?? ""} className={`${inputClass} w-24`} />
                              </label>
                            </div>
                          ))}
                        </AksiForm>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>
    </>
  );
}

async function PilihSoal({ kuisId, kodeMk, terpasang, terkunci }: { kuisId: number; kodeMk: string; terpasang: number[]; terkunci: boolean }) {
  const bank = await query<Soal>("SELECT id, tipe, teks, opsi, kunci, skor FROM bank_soal WHERE kode_mk = ? ORDER BY id", [kodeMk]);
  return (
    <Card className="mb-5">
      <CardHeader title={`Soal dari Bank Soal ${kodeMk}`} />
      <div className="p-4 pt-2 sm:p-5 sm:pt-2">
        {bank.length === 0 ? <EmptyState>Bank soal masih kosong. Tambahkan soal di menu Bank Soal.</EmptyState> : terkunci ? (
          <p className="text-sm text-muted">{terpasang.length} soal terpasang. Soal tidak dapat diubah karena kuis sudah dikerjakan.</p>
        ) : (
          <AksiForm action={aturSoalKuis} tombol="Pasang Soal Terpilih">
            <input type="hidden" name="kuis_id" value={kuisId} />
            <ul className="max-h-96 space-y-1 overflow-y-auto">
              {bank.map((s) => (
                <li key={s.id}>
                  <label className="flex items-start gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-canvas">
                    <input type="checkbox" name="soal_id" value={s.id} defaultChecked={terpasang.includes(s.id)} className="mt-0.5 size-4 accent-campus" />
                    <span><span className="text-xs font-semibold text-campus uppercase">{s.tipe}</span> · {s.teks.slice(0, 160)}{s.tipe === "pg" && <span className="text-xs text-muted"> ({opsiSoal(s).length} opsi)</span>}</span>
                  </label>
                </li>
              ))}
            </ul>
          </AksiForm>
        )}
      </div>
    </Card>
  );
}

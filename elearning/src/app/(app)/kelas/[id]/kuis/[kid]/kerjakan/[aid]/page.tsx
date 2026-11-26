import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { KerjakanKuis } from "@/components/kerjakan-kuis";
import { query, queryOne } from "@/lib/db";
import { opsiSoal, sisaDetik, type Soal } from "@/lib/kuis";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Mengerjakan Kuis" };

export default async function KerjakanPage({ params }: PageProps<"/kelas/[id]/kuis/[kid]/kerjakan/[aid]">) {
  const user = await requireUser();
  const p = await params;
  const a = await queryOne<{ id: number; urutan_soal: string; jawaban: string | null; status: string; judul: string }>(
    "SELECT a.id, a.urutan_soal, a.jawaban, a.status, k.judul FROM attempt a JOIN kuis k ON k.id = a.kuis_id WHERE a.id = ? AND a.kuis_id = ? AND a.sidik_user_id = ?",
    [Number(p.aid), Number(p.kid), user.sidikUserId],
  );
  if (!a) notFound();
  const kembali = `/kelas/${p.id}/kuis/${p.kid}`;
  if (a.status !== "berlangsung") redirect(kembali);
  const urutan = JSON.parse(a.urutan_soal) as number[];
  const soal = await query<Soal>("SELECT id, tipe, teks, opsi, kunci, skor FROM bank_soal WHERE id IN (?)", [urutan.length ? urutan : [0]]);
  const [sisa, autosave] = await Promise.all([sisaDetik(a.id), queryOne<{ nilai: string }>("SELECT nilai FROM pengaturan WHERE kunci = 'autosave_detik'")]);
  // Kunci jawaban tidak pernah dikirim ke browser.
  const tampil = urutan.map((id) => soal.find((s) => s.id === id)!).filter(Boolean).map((s) => ({ id: s.id, tipe: s.tipe, teks: s.teks, opsi: opsiSoal(s), skor: Number(s.skor) }));
  return (
    <>
      <h2 className="mb-3 text-lg font-bold">{a.judul}</h2>
      <KerjakanKuis attemptId={a.id} soal={tampil} awal={a.jawaban ? JSON.parse(a.jawaban) : {}} sisaDetik={sisa} autosaveDetik={Number(autosave?.nilai ?? 15)} kembali={kembali} />
    </>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { prosesKrs, prosesPerubahanKrs } from "@/app/actions/krs";
import { AksiForm, Field, inputClass } from "@/components/staf/form";
import { ButtonLink, Card, CardHeader, PageHeader } from "@/components/ui";
import { NAMA_HARI, getRiwayatNilai, getSkalaNilai, hitungIndeks } from "@/lib/akademik";
import { query, queryOne } from "@/lib/db";
import { formatJam, formatTanggal } from "@/lib/format";
import { lingkupKrs } from "@/lib/krs-staf";
import { punyaIzin, requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Detail KRS" };

export default async function DetailKrsPage({ params }: PageProps<"/staf/krs/[id]">) {
  const user = await requireIzin("krs", "R");
  const id = Number((await params).id);
  const lingkup = lingkupKrs(user);
  const krs = Number.isInteger(id)
    ? await queryOne<{
        id: number;
        mahasiswa_id: number;
        nim: string;
        nama: string;
        prodi: string;
        status: string;
        semester_ke: number;
        maks_sks: number;
        ips_acuan: string | null;
        ipk: string | null;
        catatan_pa: string | null;
        diajukan_at: string | null;
        ta: string;
        dosen_pa: string | null;
      }>(
        `SELECT k.id, m.id AS mahasiswa_id, m.nim, m.nama, CONCAT(p.jenjang, ' ', p.nama) AS prodi, k.status, k.semester_ke,
                k.maks_sks, k.ips_acuan, m.ipk, k.catatan_pa, k.diajukan_at, CONCAT(ta.periode, ' ', ta.tahun) AS ta, d.nama AS dosen_pa
           FROM krs k JOIN mahasiswa m ON m.id = k.mahasiswa_id JOIN prodi p ON p.id = m.prodi_id
           JOIN tahun_akademik ta ON ta.id = k.tahun_akademik_id LEFT JOIN dosen d ON d.id = m.dosen_pa_id
          WHERE k.id = ? AND ${lingkup.sql}`,
        [id, ...lingkup.params],
      )
    : null;
  if (!krs) notFound();

  const [kelas, riwayat, skala, bolehA] = await Promise.all([
    query<{ kelas_id: number; kode: string; nama: string; sks: number; semester: number; kelas: string; dosen: string | null; jadwal: string | null }>(
      `SELECT kl.id AS kelas_id, mk.kode, mk.nama, mk.sks, mk.semester, kl.nama AS kelas, d.nama AS dosen,
              (SELECT GROUP_CONCAT(CONCAT(j.hari, '|', TIME_FORMAT(j.jam_mulai,'%H:%i'), '|', TIME_FORMAT(j.jam_selesai,'%H:%i')) SEPARATOR ';')
                 FROM jadwal_kelas j WHERE j.kelas_id = kl.id) AS jadwal
         FROM krs_detail kd JOIN kelas kl ON kl.id = kd.kelas_id JOIN mata_kuliah mk ON mk.id = kl.mk_id
         LEFT JOIN dosen d ON d.id = kl.dosen_id WHERE kd.krs_id = ? ORDER BY mk.semester, mk.kode`,
      [krs.id],
    ),
    getRiwayatNilai(krs.mahasiswa_id),
    getSkalaNilai(),
    punyaIzin(user, "krs", "A"),
  ]);
  const { perSemester } = hitungIndeks(riwayat, skala);
  const total = kelas.reduce((n, k) => n + k.sks, 0);

  // Usulan tambah/batal yang menunggu: selisih terhadap KRS yang berlaku. Hanya Kaprodi yang memutuskan.
  const usulan = await query<{ id: number; diajukan_at: string; kelas_id: number; kode: string; nama: string; sks: number; kelas: string }>(
    `SELECT pr.id, pr.diajukan_at, kl.id AS kelas_id, mk.kode, mk.nama, mk.sks, kl.nama AS kelas
       FROM krs_perubahan pr JOIN krs_perubahan_detail pd ON pd.perubahan_id = pr.id
       JOIN kelas kl ON kl.id = pd.kelas_id JOIN mata_kuliah mk ON mk.id = kl.mk_id
      WHERE pr.krs_id = ? AND pr.status = 'diajukan' ORDER BY mk.semester, mk.kode`,
    [krs.id],
  );
  const selisih = [
    { judul: "Ditambah", daftar: usulan.filter((u) => !kelas.some((k) => k.kelas_id === u.kelas_id)) },
    { judul: "Dibatalkan", daftar: kelas.filter((k) => !usulan.some((u) => u.kelas_id === k.kelas_id)) },
  ];
  const totalUsulan = usulan.reduce((n, k) => n + k.sks, 0);

  return (
    <>
      <div className="mb-4">
        <ButtonLink href="/staf/krs" variant="plain">
          <ArrowLeft className="size-4" aria-hidden /> Kembali
        </ButtonLink>
      </div>
      <PageHeader
        boxed
        title={`KRS ${krs.nama}`}
        description={`${krs.nim} · ${krs.prodi} · Semester ${krs.semester_ke} · ${krs.ta} · Dosen PA: ${krs.dosen_pa ?? "-"}`}
      />
      <section className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Status", krs.status],
          ["Total SKS", `${total} / ${krs.maks_sks}`],
          ["IPS Acuan", krs.ips_acuan ?? "Paket"],
          ["IPK", krs.ipk ?? "-"],
        ].map(([l, v]) => (
          <div key={l} className="rounded-xl border border-line bg-white px-4 py-3">
            <p className="text-[11px] font-semibold tracking-wide text-gray-600 uppercase">{l}</p>
            <p className="mt-1 text-lg font-bold capitalize">{v}</p>
          </div>
        ))}
      </section>

      {usulan.length > 0 && (
        <Card className="mb-5">
          <CardHeader
            title="Usulan Tambah/Batal"
            action={<span className="text-xs text-muted">Diajukan {formatTanggal(usulan[0].diajukan_at, true)}</span>}
          />
          <div className="space-y-4 p-4 pt-2 text-sm sm:p-5 sm:pt-2">
            <p>
              Total SKS: <span className="font-semibold">{total}</span> → <span className="font-semibold">{totalUsulan}</span> (maks {krs.maks_sks})
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              {selisih.map((s) => (
                <div key={s.judul}>
                  <p className={`font-semibold ${s.judul === "Ditambah" ? "text-success" : "text-danger"}`}>{s.judul}</p>
                  <ul className="mt-1 space-y-1">
                    {s.daftar.length === 0 && <li className="text-muted">-</li>}
                    {s.daftar.map((k) => (
                      <li key={k.kelas_id}>
                        {k.kode} {k.nama} · kelas {k.kelas} · {k.sks} SKS
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            {bolehA && user.role === "kaprodi" ? (
              <div className="grid gap-5 border-t border-line pt-4 lg:grid-cols-2">
                <AksiForm action={prosesPerubahanKrs} tombol="Setujui Perubahan">
                  <input type="hidden" name="perubahan_id" value={usulan[0].id} />
                  <input type="hidden" name="keputusan" value="setuju" />
                  <Field label="Catatan untuk mahasiswa (opsional)" htmlFor="ubah-setuju">
                    <input id="ubah-setuju" name="catatan" maxLength={255} className={inputClass} />
                  </Field>
                </AksiForm>
                <AksiForm action={prosesPerubahanKrs} tombol="Tolak Perubahan" varian="bahaya">
                  <input type="hidden" name="perubahan_id" value={usulan[0].id} />
                  <input type="hidden" name="keputusan" value="tolak" />
                  <Field label="Alasan penolakan (wajib)" htmlFor="ubah-tolak">
                    <textarea id="ubah-tolak" name="catatan" rows={2} required minLength={5} maxLength={255} className={inputClass} />
                  </Field>
                </AksiForm>
              </div>
            ) : (
              <p className="text-muted">Menunggu keputusan Kaprodi.</p>
            )}
          </div>
        </Card>
      )}

      <Card className="mb-5">
        <CardHeader title="Mata Kuliah Diambil" action={krs.diajukan_at && <span className="text-xs text-muted">Diajukan {formatTanggal(krs.diajukan_at, true)}</span>} />
        <div className="overflow-x-auto p-4 pt-2 sm:p-5 sm:pt-2">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="bg-canvas text-[13px] font-semibold">
                <th scope="col" className="px-3 py-2.5">Mata Kuliah</th>
                <th scope="col" className="px-3 py-2.5 text-right">SKS</th>
                <th scope="col" className="px-3 py-2.5">Kelas</th>
                <th scope="col" className="px-3 py-2.5">Jadwal</th>
                <th scope="col" className="px-3 py-2.5">Dosen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {kelas.map((k) => (
                <tr key={k.kelas_id}>
                  <td className="px-3 py-2.5">
                    <span className="font-semibold">{k.nama}</span>
                    <span className="block text-xs text-muted">{k.kode} · smt {k.semester}</span>
                  </td>
                  <td className="px-3 py-2.5 text-right">{k.sks}</td>
                  <td className="px-3 py-2.5">{k.kelas}</td>
                  <td className="px-3 py-2.5 text-xs">
                    {(k.jadwal ?? "").split(";").filter(Boolean).map((j) => {
                      const [h, m, s] = j.split("|");
                      return <span key={j} className="block">{NAMA_HARI[Number(h)]} {formatJam(m)}–{formatJam(s)}</span>;
                    })}
                  </td>
                  <td className="px-3 py-2.5 text-xs">{k.dosen ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Riwayat IPS" />
          <ul className="divide-y divide-line p-4 pt-2 text-sm sm:p-5 sm:pt-2">
            {perSemester.length === 0 && <li className="py-2 text-muted">Belum ada riwayat nilai.</li>}
            {perSemester.map((s) => (
              <li key={s.ta_kode} className="flex justify-between py-2">
                <span>Semester {s.semester_ke} · {s.label}</span>
                <span className="font-semibold">{s.ips?.toFixed(2) ?? "-"} ({s.sks} SKS)</span>
              </li>
            ))}
          </ul>
        </Card>
        {bolehA && krs.status === "diajukan" && (
          <Card>
            <CardHeader title="Keputusan Dosen PA" />
            <div className="space-y-5 p-4 pt-2 sm:p-5 sm:pt-2">
              <AksiForm action={prosesKrs} tombol="Setujui KRS">
                <input type="hidden" name="krs_id" value={krs.id} />
                <input type="hidden" name="keputusan" value="setuju" />
                <Field label="Catatan untuk mahasiswa (opsional)" htmlFor="cat-setuju">
                  <input id="cat-setuju" name="catatan" maxLength={255} className={inputClass} />
                </Field>
              </AksiForm>
              <AksiForm action={prosesKrs} tombol="Tolak KRS" varian="bahaya">
                <input type="hidden" name="krs_id" value={krs.id} />
                <input type="hidden" name="keputusan" value="tolak" />
                <Field label="Alasan penolakan (wajib)" htmlFor="cat-tolak">
                  <textarea id="cat-tolak" name="catatan" rows={2} required minLength={5} maxLength={255} className={inputClass} />
                </Field>
              </AksiForm>
            </div>
          </Card>
        )}
        {krs.catatan_pa && krs.status !== "diajukan" && (
          <Card className="p-4 text-sm sm:p-5">
            <span className="font-semibold">Catatan PA:</span> {krs.catatan_pa}
          </Card>
        )}
      </div>
    </>
  );
}

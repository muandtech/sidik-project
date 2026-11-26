import type { Metadata } from "next";
import QRCode from "qrcode";
import { bukaKodePresensi, presensiKode, simpanPresensiManual } from "@/app/actions/presensi";
import { AksiForm, Field, inputClass } from "@/components/form";
import { Card, CardHeader, EmptyState } from "@/components/ui";
import { aksesKelas } from "@/lib/akses";
import { query, queryOne } from "@/lib/db";
import { formatTanggal } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { APP_URL } from "@/lib/sidik";

export const metadata: Metadata = { title: "Presensi" };

const STATUS = ["hadir", "izin", "sakit", "alpa"] as const;

// FR-EL-09/14, BR-EL-03: presensi per pertemuan (manual / kode-QR) dan rekap syarat ujian.
export default async function PresensiPage({ params, searchParams }: PageProps<"/kelas/[id]/presensi">) {
  const user = await requireUser();
  const { course, peran } = await aksesKelas(user, Number((await params).id));
  const sp = await searchParams;
  const min = Number((await queryOne<{ nilai: string }>("SELECT nilai FROM pengaturan WHERE kunci = 'presensi_minimal_persen'"))?.nilai ?? 75);
  const [pertemuan, peserta, catatan] = await Promise.all([
    query<{ id: number; ke: number; tanggal: string | null; topik: string | null; kode: string | null; berlaku_sampai: string | null; aktif: number }>(
      `SELECT p.id, p.ke, p.tanggal, p.topik, s.kode, s.berlaku_sampai, s.berlaku_sampai > NOW() AS aktif
         FROM pertemuan p LEFT JOIN presensi_sesi s ON s.pertemuan_id = p.id WHERE p.course_id = ? ORDER BY p.ke`,
      [course.id],
    ),
    query<{ sidik_user_id: number; nim: string; nama: string }>("SELECT sidik_user_id, nim, nama FROM enrollment WHERE course_id = ? AND status = 'aktif' ORDER BY nim", [course.id]),
    query<{ pertemuan_id: number; sidik_user_id: number; status: (typeof STATUS)[number]; metode: string }>(
      "SELECT pr.pertemuan_id, pr.sidik_user_id, pr.status, pr.metode FROM presensi pr JOIN pertemuan p ON p.id = pr.pertemuan_id WHERE p.course_id = ?",
      [course.id],
    ),
  ]);
  const terisi = new Set(catatan.map((c) => c.pertemuan_id));
  const rekap = (uid: number) => {
    const hadir = catatan.filter((c) => c.sidik_user_id === uid && c.status === "hadir").length;
    return { hadir, persen: terisi.size ? Math.round((hadir / terisi.size) * 100) : 0 };
  };

  if (peran === "mahasiswa") {
    const r = rekap(user.sidikUserId);
    return (
      <>
        <Card className="mb-5 p-4 sm:p-5">
          <AksiForm action={presensiKode} tombol="Presensi" resetSukses>
            <input type="hidden" name="course_id" value={course.id} />
            <Field label="Kode presensi dari dosen" htmlFor="kode-presensi" className="max-w-xs">
              <input id="kode-presensi" name="kode" inputMode="numeric" required maxLength={10} defaultValue={typeof sp.kode === "string" ? sp.kode : ""} className={inputClass} />
            </Field>
          </AksiForm>
        </Card>
        <Card>
          <CardHeader title={`Kehadiran Saya: ${r.hadir}/${terisi.size} (${r.persen}%)`} action={<span className={`text-xs font-semibold ${r.persen >= min ? "text-success" : "text-danger"}`}>Syarat UAS {min}%</span>} />
          <ul className="divide-y divide-line px-4 pb-3 text-sm sm:px-5">
            {pertemuan.filter((p) => terisi.has(p.id)).map((p) => {
              const c = catatan.find((x) => x.pertemuan_id === p.id && x.sidik_user_id === user.sidikUserId);
              return <li key={p.id} className="flex justify-between py-2"><span>Pertemuan {p.ke}{p.topik && ` · ${p.topik}`}</span><span className={`font-semibold capitalize ${c?.status === "hadir" ? "text-success" : "text-danger"}`}>{c?.status ?? "alpa"}</span></li>;
            })}
            {terisi.size === 0 && <li className="py-2 text-muted">Belum ada presensi.</li>}
          </ul>
        </Card>
      </>
    );
  }

  const pilih = pertemuan.find((p) => String(p.id) === sp.p) ?? pertemuan.find((p) => !terisi.has(p.id)) ?? pertemuan[0];
  const qr = pilih?.aktif && pilih.kode ? await QRCode.toString(`${APP_URL()}/kelas/${course.id}/presensi?kode=${pilih.kode}`, { type: "svg", margin: 1, width: 200 }) : null;
  return (
    <>
      <Card className="mb-5">
        <nav aria-label="Pilih pertemuan" className="flex gap-1 overflow-x-auto border-b border-line p-3">
          {pertemuan.map((p) => (
            <a key={p.id} href={`?p=${p.id}`} aria-current={p.id === pilih?.id ? "page" : undefined} className={`rounded-md px-2.5 py-1 text-[13px] font-semibold whitespace-nowrap ${p.id === pilih?.id ? "bg-campus text-white" : terisi.has(p.id) ? "bg-green-50 text-campus" : "hover:bg-canvas"}`}>
              P{p.ke}
            </a>
          ))}
        </nav>
        {pilih && (
          <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-[1fr_260px]">
            <div>
              <h2 className="mb-2 font-bold">Pertemuan {pilih.ke}{pilih.topik && ` · ${pilih.topik}`}</h2>
              {peserta.length === 0 ? <EmptyState>Belum ada peserta.</EmptyState> : peran === "dosen" ? (
                <AksiForm action={simpanPresensiManual} tombol="Simpan Presensi">
                  <input type="hidden" name="pertemuan_id" value={pilih.id} />
                  <ul className="divide-y divide-line">
                    {peserta.map((m) => {
                      const c = catatan.find((x) => x.pertemuan_id === pilih.id && x.sidik_user_id === m.sidik_user_id);
                      return (
                        <li key={m.sidik_user_id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
                          <span>{m.nama} <span className="text-xs text-muted">{m.nim}{c?.metode === "kode" && " · via kode"}</span></span>
                          <span className="flex gap-2 text-xs">
                            {STATUS.map((s) => (
                              <label key={s} className="flex items-center gap-1 capitalize">
                                <input type="radio" name={`status_${m.sidik_user_id}`} value={s} defaultChecked={(c?.status ?? (terisi.has(pilih.id) ? "alpa" : "hadir")) === s} className="accent-campus" />{s}
                              </label>
                            ))}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </AksiForm>
              ) : <p className="text-sm text-muted">Mode pantau.</p>}
            </div>
            {peran === "dosen" && (
              <div className="rounded-lg border border-line p-3 text-center">
                <p className="text-sm font-semibold">Presensi mandiri</p>
                {pilih.aktif && pilih.kode ? (
                  <>
                    <p className="my-2 font-mono text-3xl font-bold tracking-widest">{pilih.kode}</p>
                    {qr && <span className="mx-auto block size-44 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: qr }} />}
                    <p className="mt-1 text-xs text-muted">Berlaku s.d. {formatTanggal(pilih.berlaku_sampai, true)}</p>
                  </>
                ) : <p className="my-2 text-xs text-muted">Belum ada kode aktif.</p>}
                <AksiForm action={bukaKodePresensi} tombol={pilih.aktif ? "Buat Kode Baru" : "Buka Kode Presensi"} varian="biasa" className="mt-2 [&>div]:justify-center">
                  <input type="hidden" name="pertemuan_id" value={pilih.id} />
                </AksiForm>
              </div>
            )}
          </div>
        )}
      </Card>
      <Card>
        <CardHeader title={`Rekap Kehadiran (${terisi.size} pertemuan tercatat, syarat UAS ${min}%)`} />
        <ul className="divide-y divide-line px-4 pb-3 text-sm sm:px-5">
          {peserta.map((m) => {
            const r = rekap(m.sidik_user_id);
            return <li key={m.sidik_user_id} className="flex justify-between py-2"><span>{m.nama} <span className="text-xs text-muted">{m.nim}</span></span><span className={`font-semibold ${r.persen >= min ? "text-success" : "text-danger"}`}>{r.hadir}/{terisi.size} · {r.persen}%</span></li>;
          })}
        </ul>
      </Card>
    </>
  );
}

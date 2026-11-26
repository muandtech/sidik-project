import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, CardHeader, CardLink, EmptyState, PageHeader } from "@/components/ui";
import { NAMA_HARI, PERIODE, dalamPeriode, getJadwalDosen, getTahunAktif, labelTA, type JenisPeriode } from "@/lib/akademik";
import { query, queryOne } from "@/lib/db";
import { formatJam, formatRupiah, formatTanggal, formatTanggalPanjang, hariIniWib, sapaan } from "@/lib/format";
import { LABEL_ROLE, getSessionUser } from "@/lib/session";

export const metadata: Metadata = { title: "Dashboard Staf" };

type Statistik = { label: string; nilai: string | number; catatan?: string; href?: string };

function KartuStatistik({ items }: { items: Statistik[] }) {
  return (
    <section aria-label="Ringkasan" className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((s) => {
        const isi = (
          <>
            <p className="text-[11px] font-semibold tracking-wide text-gray-600 uppercase">{s.label}</p>
            <p className="mt-1 text-xl font-bold break-words text-ink sm:text-2xl">{s.nilai}</p>
            {s.catatan && <p className="mt-0.5 text-xs text-muted">{s.catatan}</p>}
          </>
        );
        return s.href ? (
          <Link key={s.label} href={s.href} className="min-w-0 rounded-xl border border-line bg-white px-4 py-3.5 hover:border-brand">
            {isi}
          </Link>
        ) : (
          <div key={s.label} className="min-w-0 rounded-xl border border-line bg-white px-4 py-3.5">
            {isi}
          </div>
        );
      })}
    </section>
  );
}

// SD-S2-03: dashboard per role aktif. Dosen melihat kelas & KRS bimbingan, BAAK periode akademik, pimpinan statistik.
export default async function DashboardStafPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const ta = await getTahunAktif();
  const hari = hariIniWib();

  return (
    <>
      <PageHeader
        boxed
        title={`${sapaan()}, ${user.nama.split(",")[0]}`}
        description={`Dashboard ${LABEL_ROLE[user.role]}${ta ? ` · Semester aktif ${labelTA(ta)}` : " · Belum ada semester aktif"}`}
      />
      {(user.role === "dosen" || user.role === "kaprodi") && user.dosenId && (
        <DashboardDosen dosenId={user.dosenId} taId={ta?.id ?? 0} hari={hari} kaprodi={user.role === "kaprodi"} />
      )}
      {user.role === "baak" && <DashboardBaak taId={ta?.id ?? 0} />}
      {(user.role === "pimpinan" || user.role === "superadmin" || user.role === "keuangan") && (
        <DashboardPimpinan taId={ta?.id ?? 0} superadmin={user.role === "superadmin"} />
      )}
      {ta && <PeriodeAkademik ta={ta} />}
    </>
  );
}

async function DashboardDosen({ dosenId, taId, hari, kaprodi }: { dosenId: number; taId: number; hari: number; kaprodi: boolean }) {
  const [jadwalHariIni, kelas, menunggu, bimbingan, nilaiValidasi] = await Promise.all([
    getJadwalDosen(dosenId, taId, hari),
    query<{ id: number; kode: string; nama: string; kelas: string; sks: number; terisi: number; kuota: number; dinilai: number }>(
      `SELECT kl.id, mk.kode, mk.nama, kl.nama AS kelas, mk.sks, kl.terisi, kl.kuota,
              (SELECT COUNT(*) FROM krs_detail kd JOIN nilai n ON n.krs_detail_id = kd.id WHERE kd.kelas_id = kl.id) AS dinilai
         FROM kelas kl JOIN mata_kuliah mk ON mk.id = kl.mk_id
        WHERE kl.dosen_id = ? AND kl.tahun_akademik_id = ?
        ORDER BY mk.kode, kl.nama`,
      [dosenId, taId],
    ),
    query<{ id: number; nim: string; nama: string; diajukan_at: string; sks: number }>(
      `SELECT k.id, m.nim, m.nama, k.diajukan_at,
              (SELECT COALESCE(SUM(mk.sks),0) FROM krs_detail kd JOIN kelas kl ON kl.id = kd.kelas_id
                 JOIN mata_kuliah mk ON mk.id = kl.mk_id WHERE kd.krs_id = k.id) AS sks
         FROM krs k JOIN mahasiswa m ON m.id = k.mahasiswa_id
        WHERE m.dosen_pa_id = ? AND k.status = 'diajukan'
        ORDER BY k.diajukan_at`,
      [dosenId],
    ),
    queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM mahasiswa WHERE dosen_pa_id = ? AND status_akademik = 'aktif'", [dosenId]),
    kaprodi
      ? queryOne<{ n: number }>(
          `SELECT COUNT(DISTINCT kl.id) AS n FROM nilai n
             JOIN krs_detail kd ON kd.id = n.krs_detail_id JOIN kelas kl ON kl.id = kd.kelas_id
             JOIN mata_kuliah mk ON mk.id = kl.mk_id JOIN kurikulum ku ON ku.id = mk.kurikulum_id
             JOIN prodi p ON p.id = ku.prodi_id
            WHERE p.kaprodi_id = ? AND n.status = 'diajukan'`,
          [dosenId],
        )
      : Promise.resolve(null),
  ]);

  const statistik: Statistik[] = [
    { label: "Kelas Diampu", nilai: kelas.length, catatan: "Semester aktif", href: "/staf/nilai" },
    { label: "Mengajar Hari Ini", nilai: jadwalHariIni.length, catatan: NAMA_HARI[hari] },
    { label: "Mahasiswa Bimbingan", nilai: Number(bimbingan?.n ?? 0), href: "/staf/perwalian" },
    { label: "KRS Menunggu", nilai: menunggu.length, catatan: "Perlu persetujuan Anda", href: "/staf/krs" },
  ];
  if (nilaiValidasi) {
    statistik[1] = { label: "Kelas Menunggu Validasi", nilai: Number(nilaiValidasi.n), catatan: "Nilai diajukan dosen", href: "/staf/nilai?tab=validasi" };
  }

  return (
    <>
      <KartuStatistik items={statistik} />
      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="KRS Bimbingan Menunggu Persetujuan" action={<CardLink href="/staf/krs">Lihat semua</CardLink>} />
          <div className="p-4 pt-2 sm:p-5 sm:pt-2">
            {menunggu.length === 0 ? (
              <EmptyState>Tidak ada KRS yang menunggu persetujuan.</EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {menunggu.slice(0, 6).map((k) => (
                  <li key={k.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span>
                      <span className="font-semibold">{k.nama}</span>
                      <span className="block text-xs text-muted">
                        {k.nim} · {k.sks} SKS · diajukan {formatTanggal(k.diajukan_at, true)}
                      </span>
                    </span>
                    <Link href={`/staf/krs/${k.id}`} className="shrink-0 text-[13px] font-semibold text-brand hover:underline">
                      Tinjau
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title={`Jadwal Mengajar Hari Ini (${NAMA_HARI[hari]})`} />
          <div className="p-4 pt-2 sm:p-5 sm:pt-2">
            {jadwalHariIni.length === 0 ? (
              <EmptyState>Tidak ada jadwal mengajar hari ini.</EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {jadwalHariIni.map((j) => (
                  <li key={j.jadwal_id} className="py-2.5 text-sm">
                    <span className="font-semibold">
                      {formatJam(j.jam_mulai)}–{formatJam(j.jam_selesai)} · {j.nama_mk} ({j.kelas})
                    </span>
                    <span className="block text-xs text-muted">{j.ruang ?? "Ruang belum ditentukan"}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>
      <Card className="mb-5">
        <CardHeader title="Kelas yang Diampu" />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          {kelas.length === 0 ? (
            <EmptyState>Belum ada kelas yang diampu pada semester aktif.</EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead>
                  <tr className="bg-canvas text-[13px] font-semibold">
                    <th scope="col" className="px-3 py-2.5">Mata Kuliah</th>
                    <th scope="col" className="px-3 py-2.5">Kelas</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Peserta</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Sudah Dinilai</th>
                    <th scope="col" className="px-3 py-2.5"><span className="sr-only">Aksi</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {kelas.map((k) => (
                    <tr key={k.id}>
                      <td className="px-3 py-2.5">
                        <span className="font-semibold">{k.nama}</span>
                        <span className="block text-xs text-muted">{k.kode} · {k.sks} SKS</span>
                      </td>
                      <td className="px-3 py-2.5">{k.kelas}</td>
                      <td className="px-3 py-2.5 text-right">{k.terisi}/{k.kuota}</td>
                      <td className="px-3 py-2.5 text-right">{k.dinilai}</td>
                      <td className="px-3 py-2.5 text-right">
                        <Link href={`/staf/nilai/${k.id}`} className="text-[13px] font-semibold text-brand hover:underline">
                          Input Nilai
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

async function DashboardBaak({ taId }: { taId: number }) {
  const s = await queryOne<{ mhs: number; dosen: number; kelas: number; draf: number; diajukan: number; disetujui: number; publikasi: number }>(
    `SELECT (SELECT COUNT(*) FROM mahasiswa WHERE status_akademik = 'aktif') AS mhs,
            (SELECT COUNT(*) FROM dosen WHERE aktif = 1) AS dosen,
            (SELECT COUNT(*) FROM kelas WHERE tahun_akademik_id = ?) AS kelas,
            (SELECT COUNT(*) FROM krs WHERE tahun_akademik_id = ? AND status = 'draf') AS draf,
            (SELECT COUNT(*) FROM krs WHERE tahun_akademik_id = ? AND status = 'diajukan') AS diajukan,
            (SELECT COUNT(*) FROM krs WHERE tahun_akademik_id = ? AND status = 'disetujui') AS disetujui,
            (SELECT COUNT(DISTINCT kd.kelas_id) FROM nilai n JOIN krs_detail kd ON kd.id = n.krs_detail_id
              WHERE n.status = 'divalidasi') AS publikasi`,
    [taId, taId, taId, taId],
  );
  return (
    <KartuStatistik
      items={[
        { label: "Mahasiswa Aktif", nilai: Number(s?.mhs ?? 0), href: "/staf/master/mahasiswa" },
        { label: "Kelas Semester Ini", nilai: Number(s?.kelas ?? 0), catatan: `${s?.dosen ?? 0} dosen aktif`, href: "/staf/kelas" },
        {
          label: "KRS Masuk",
          nilai: Number(s?.disetujui ?? 0) + Number(s?.diajukan ?? 0),
          catatan: `${s?.disetujui ?? 0} disetujui · ${s?.diajukan ?? 0} menunggu PA · ${s?.draf ?? 0} draf`,
          href: "/staf/krs",
        },
        { label: "Siap Dipublikasi", nilai: Number(s?.publikasi ?? 0), catatan: "Kelas dengan nilai tervalidasi", href: "/staf/nilai?tab=publikasi" },
      ]}
    />
  );
}

async function DashboardPimpinan({ taId, superadmin }: { taId: number; superadmin: boolean }) {
  const [s, sebaran, prodi, audit] = await Promise.all([
    queryOne<{ mhs: number; krs: number; tagihan: string; diterima: string }>(
      `SELECT (SELECT COUNT(*) FROM mahasiswa WHERE status_akademik = 'aktif') AS mhs,
              (SELECT COUNT(*) FROM krs WHERE tahun_akademik_id = ? AND status IN ('diajukan','disetujui')) AS krs,
              (SELECT COALESCE(SUM(jumlah),0) FROM tagihan WHERE status_terbit = 'terbit') AS tagihan,
              (SELECT COALESCE(SUM(dibayar),0) FROM tagihan WHERE status_terbit = 'terbit') AS diterima`,
      [taId],
    ),
    query<{ rentang: string; n: number }>(
      `SELECT CASE WHEN ipk IS NULL THEN 'Belum ada' WHEN ipk >= 3.5 THEN '≥ 3,50' WHEN ipk >= 3 THEN '3,00–3,49'
                   WHEN ipk >= 2.5 THEN '2,50–2,99' ELSE '< 2,50' END AS rentang, COUNT(*) AS n
         FROM mahasiswa WHERE status_akademik = 'aktif' GROUP BY rentang ORDER BY MIN(COALESCE(ipk, -1)) DESC`,
    ),
    query<{ nama: string; jenjang: string; n: number }>(
      `SELECT p.nama, p.jenjang, COUNT(m.id) AS n FROM prodi p
         LEFT JOIN mahasiswa m ON m.prodi_id = p.id AND m.status_akademik = 'aktif'
        WHERE p.aktif = 1 GROUP BY p.id ORDER BY p.nama`,
    ),
    superadmin
      ? query<{ id: number; aksi: string; keterangan: string | null; oleh: string | null; created_at: string }>(
          `SELECT a.id, a.aksi, a.keterangan, COALESCE(u.nama, u.username) AS oleh, a.created_at
             FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 8`,
        )
      : Promise.resolve([]),
  ]);
  const tunggakan = Number(s?.tagihan ?? 0) - Number(s?.diterima ?? 0);
  const maks = Math.max(1, ...sebaran.map((x) => Number(x.n)));

  return (
    <>
      <KartuStatistik
        items={[
          { label: "Mahasiswa Aktif", nilai: Number(s?.mhs ?? 0) },
          { label: "KRS Masuk", nilai: Number(s?.krs ?? 0), catatan: "Semester aktif" },
          { label: "Penerimaan UKT", nilai: formatRupiah(s?.diterima ?? 0), catatan: `dari ${formatRupiah(s?.tagihan ?? 0)}` },
          { label: "Belum Dibayar", nilai: formatRupiah(tunggakan), catatan: "Seluruh tagihan terbit" },
        ]}
      />
      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Sebaran IPK Mahasiswa Aktif" />
          <ul className="space-y-2.5 p-4 pt-2 sm:p-5 sm:pt-2">
            {sebaran.map((x) => (
              <li key={x.rentang} className="grid grid-cols-[90px_1fr_36px] items-center gap-3 text-sm">
                <span className="text-muted">{x.rentang}</span>
                <span className="h-2.5 rounded-full bg-canvas">
                  <span className="block h-2.5 rounded-full bg-brand" style={{ width: `${(Number(x.n) / maks) * 100}%` }} />
                </span>
                <span className="text-right font-semibold">{x.n}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Mahasiswa Aktif per Prodi" />
          <ul className="divide-y divide-line p-4 pt-2 sm:p-5 sm:pt-2">
            {prodi.map((p) => (
              <li key={p.nama} className="flex justify-between py-2 text-sm">
                <span>
                  {p.jenjang} {p.nama}
                </span>
                <span className="font-semibold">{p.n}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      {superadmin && (
        <Card className="mb-5">
          <CardHeader title="Aktivitas Terbaru" action={<CardLink href="/staf/audit">Audit log</CardLink>} />
          <ul className="divide-y divide-line p-4 pt-2 text-sm sm:p-5 sm:pt-2">
            {audit.map((a) => (
              <li key={a.id} className="flex flex-wrap justify-between gap-x-3 py-2">
                <span>
                  <span className="font-semibold">{a.aksi}</span> {a.keterangan && <span className="text-muted">· {a.keterangan}</span>}
                </span>
                <span className="text-xs text-muted">
                  {a.oleh ?? "-"} · {formatTanggal(a.created_at, true)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function PeriodeAkademik({ ta }: { ta: NonNullable<Awaited<ReturnType<typeof getTahunAktif>>> }) {
  return (
    <Card>
      <CardHeader title={`Periode Akademik ${labelTA(ta)}`} action={<CardLink href="/staf/tahun-akademik">Kalender</CardLink>} />
      <ul className="grid gap-2 p-4 pt-2 sm:grid-cols-2 sm:p-5 sm:pt-2 lg:grid-cols-3">
        {(Object.keys(PERIODE) as JenisPeriode[]).map((j) => {
          const buka = dalamPeriode(ta, j);
          const mulai = ta[PERIODE[j].mulai];
          const selesai = ta[PERIODE[j].selesai];
          return (
            <li key={j} className="rounded-lg border border-line px-3 py-2.5 text-sm">
              <span className="flex items-center justify-between gap-2">
                <span className="font-semibold">{PERIODE[j].label}</span>
                <span className={`text-[11px] font-bold uppercase ${buka ? "text-success" : "text-muted"}`}>{buka ? "Dibuka" : "Tutup"}</span>
              </span>
              <span className="block text-xs text-muted">
                {mulai && selesai ? `${formatTanggalPanjang(mulai)} – ${formatTanggalPanjang(selesai)}` : "Belum dijadwalkan"}
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

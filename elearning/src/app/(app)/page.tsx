import type { Metadata } from "next";
import Link from "next/link";
import { KartuKelas } from "@/components/kartu-kelas";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { query } from "@/lib/db";
import { formatTanggal, sapaan } from "@/lib/format";
import { kelasSaya } from "@/lib/kelas";
import { LABEL_ROLE, requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Beranda" };

// FR-EL-16: dashboard per role — mahasiswa (kelas & tenggat), dosen (kelas ampu & perlu dinilai), Kaprodi (monitoring).
export default async function Beranda() {
  const user = await requireUser();
  const kelas = (await kelasSaya(user)).filter((k) => k.status === "aktif");
  const dosen = user.role === "dosen" || user.role === "kaprodi";
  const [tenggat, perluNilai, esai, notif] = await Promise.all([
    query<{ jenis: string; id: number; course_id: number; judul: string; nama_mk: string; waktu: string }>(
      `SELECT 'Tugas' AS jenis, t.id, t.course_id, t.judul, c.nama_mk, t.tenggat AS waktu FROM tugas t JOIN courses c ON c.id = t.course_id
         JOIN enrollment e ON e.course_id = c.id AND e.sidik_user_id = ? AND e.status = 'aktif'
        WHERE t.tenggat > NOW() AND NOT EXISTS (SELECT 1 FROM submission s WHERE s.tugas_id = t.id AND s.sidik_user_id = ?)
       UNION ALL
       SELECT UPPER(k.jenis), k.id, k.course_id, k.judul, c.nama_mk, k.tutup_at FROM kuis k JOIN courses c ON c.id = k.course_id
         JOIN enrollment e ON e.course_id = c.id AND e.sidik_user_id = ? AND e.status = 'aktif'
        WHERE k.dipublikasi = 1 AND k.tutup_at > NOW() AND NOT EXISTS (SELECT 1 FROM attempt a WHERE a.kuis_id = k.id AND a.sidik_user_id = ?)
       ORDER BY waktu LIMIT 8`,
      [user.sidikUserId, user.sidikUserId, user.sidikUserId, user.sidikUserId],
    ),
    dosen
      ? query<{ tugas_id: number; course_id: number; judul: string; nama_mk: string; n: number }>(
          `SELECT t.id AS tugas_id, t.course_id, t.judul, c.nama_mk, COUNT(*) AS n FROM submission s JOIN tugas t ON t.id = s.tugas_id
             JOIN courses c ON c.id = t.course_id JOIN course_teacher ct ON ct.course_id = c.id AND ct.sidik_user_id = ?
            WHERE s.nilai IS NULL GROUP BY t.id ORDER BY MIN(s.submitted_at) LIMIT 8`,
          [user.sidikUserId],
        )
      : Promise.resolve([]),
    dosen
      ? query<{ kuis_id: number; course_id: number; judul: string; n: number }>(
          `SELECT k.id AS kuis_id, k.course_id, k.judul, COUNT(*) AS n FROM attempt a JOIN kuis k ON k.id = a.kuis_id
             JOIN course_teacher ct ON ct.course_id = k.course_id AND ct.sidik_user_id = ? WHERE a.status = 'selesai' GROUP BY k.id`,
          [user.sidikUserId],
        )
      : Promise.resolve([]),
    query<{ id: number; judul: string; pesan: string; tautan: string | null; created_at: string }>(
      "SELECT id, judul, pesan, tautan, created_at FROM notifikasi WHERE sidik_user_id = ? AND dibaca_at IS NULL ORDER BY id DESC LIMIT 5",
      [user.sidikUserId],
    ),
  ]);

  return (
    <>
      <PageHeader boxed title={`${sapaan()}, ${user.nama.split(/[ ,]/)[0]}`} description={`${LABEL_ROLE[user.role]} · ${kelas.length} kelas aktif`} />
      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        {dosen ? (
          <Card>
            <CardHeader title="Perlu Dinilai" />
            <ul className="divide-y divide-line p-4 pt-2 text-sm sm:p-5 sm:pt-2">
              {perluNilai.length === 0 && esai.length === 0 && <li className="py-2 text-muted">Semua pengumpulan sudah dinilai.</li>}
              {perluNilai.map((p) => (
                <li key={`t${p.tugas_id}`} className="py-2"><Link href={`/kelas/${p.course_id}/tugas/${p.tugas_id}`} className="font-semibold hover:text-campus">{p.judul}</Link> <span className="text-xs text-muted">· {p.nama_mk} · {p.n} pengumpulan</span></li>
              ))}
              {esai.map((e) => (
                <li key={`k${e.kuis_id}`} className="py-2"><Link href={`/kelas/${e.course_id}/kuis/${e.kuis_id}`} className="font-semibold hover:text-campus">{e.judul}</Link> <span className="text-xs text-muted">· {e.n} jawaban esai</span></li>
              ))}
            </ul>
          </Card>
        ) : (
          <Card>
            <CardHeader title="Tenggat Terdekat" />
            <ul className="divide-y divide-line p-4 pt-2 text-sm sm:p-5 sm:pt-2">
              {tenggat.length === 0 && <li className="py-2 text-muted">Tidak ada tenggat terdekat.</li>}
              {tenggat.map((t) => (
                <li key={`${t.jenis}${t.id}`} className="py-2">
                  <Link href={`/kelas/${t.course_id}/${t.jenis === "Tugas" ? "tugas" : "kuis"}/${t.id}`} className="font-semibold hover:text-campus">{t.judul}</Link>
                  <span className="block text-xs text-muted">{t.jenis} · {t.nama_mk} · {formatTanggal(t.waktu, true)}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <Card>
          <CardHeader title="Notifikasi Baru" />
          <ul className="divide-y divide-line p-4 pt-2 text-sm sm:p-5 sm:pt-2">
            {notif.length === 0 && <li className="py-2 text-muted">Tidak ada notifikasi baru.</li>}
            {notif.map((n) => (
              <li key={n.id} className="py-2">
                {n.tautan ? <Link href={n.tautan} className="font-semibold hover:text-campus">{n.judul}</Link> : <span className="font-semibold">{n.judul}</span>}
                <span className="block text-xs text-muted">{n.pesan} · {formatTanggal(n.created_at, true)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <h2 className="mb-3 text-[17px] font-bold">Kelas Aktif</h2>
      {kelas.length === 0 ? (
        <EmptyState>
          {user.role === "kaprodi" || user.role === "pimpinan" || user.role === "admin" ? (
            <>Buka menu <Link href="/monitoring" className="font-semibold text-campus">Monitoring</Link> untuk memantau kelas.</>
          ) : (
            "Belum ada kelas. Kelas muncul otomatis setelah KRS Anda disetujui di SIDIK."
          )}
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{kelas.map((k) => <KartuKelas key={k.id} k={k} />)}</div>
      )}
    </>
  );
}

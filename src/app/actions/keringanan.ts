"use server";

import type { RowDataPacket } from "mysql2/promise";
import { GagalAksi, idDari, jalankan, tanggal, teks, type AksiState } from "@/lib/aksi";
import { perbaruiAksesKrs } from "@/lib/akses-krs";
import { catatAudit } from "@/lib/audit";
import { hapusBukti, simpanBukti } from "@/lib/bukti-bayar";
import { bentukTermin } from "@/lib/cicilan";
import { withTransaction } from "@/lib/db";
import { formatRupiah } from "@/lib/format";
import { keteranganAuditTagihan } from "@/lib/keuangan";
import { getPengaturan } from "@/lib/konfigurasi";
import { kirimNotifikasi } from "@/lib/notifikasi";
import { requireIzin } from "@/lib/rbac";

const LABEL = { cicilan: "Cicilan", keringanan: "Keringanan UKT", dispensasi: "Dispensasi" } as const;
type Jenis = keyof typeof LABEL;

/** FR-KEU-08/09: mahasiswa mengajukan cicilan, keringanan nominal, atau dispensasi dengan alasan & dokumen pendukung. */
export async function ajukanKeringanan(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("keringanan", "C");
  if (!user.mahasiswaId) throw new Error("Bukan akun mahasiswa.");
  const tagihanId = idDari(formData, "tagihan_id");
  const jenis = teks(formData, "jenis") as Jenis;
  if (!(jenis in LABEL)) return { error: "Pilih jenis pengajuan." };
  const alasan = teks(formData, "alasan", 2000);
  if (alasan.length < 20) return { error: "Jelaskan alasan pengajuan (minimal 20 karakter)." };
  const pengaturan = await getPengaturan();
  const maksTermin = Number(pengaturan.cicilan_maks_termin) || 6;
  const termin = jenis === "cicilan" ? Number(formData.get("jumlah_termin")) : null;
  if (jenis === "cicilan" && !(Number.isInteger(termin) && termin! >= 2 && termin! <= maksTermin)) {
    return { error: `Jumlah cicilan 2–${maksTermin} kali.` };
  }
  const diminta = jenis === "keringanan" ? Number(String(formData.get("nominal_diminta") ?? "").replace(/\D/g, "")) : null;
  if (jenis === "keringanan" && !(diminta! >= 0)) return { error: "Isi nominal yang dimohonkan." };

  const berkas = formData.get("dokumen");
  const disimpan = berkas instanceof File && berkas.size > 0 ? await simpanBukti(berkas, Number(pengaturan.konfirmasi_maks_berkas_mb) || 2) : null;
  if (typeof disimpan === "string") return { error: `Dokumen: ${disimpan}` };

  try {
    const hasil = await jalankan(() =>
      withTransaction(async (conn) => {
        const [[t]] = await conn.query<RowDataPacket[]>(
          `SELECT t.id, t.no_tagihan, t.jumlah, t.status,
                  (SELECT COUNT(*) FROM tagihan_termin tt WHERE tt.tagihan_id = t.id) AS termin,
                  (SELECT COUNT(*) FROM pengajuan_keringanan p WHERE p.tagihan_id = t.id AND p.status = 'diajukan') AS menunggu
             FROM tagihan t WHERE t.id = ? AND t.mahasiswa_id = ? AND t.status_terbit = 'terbit' FOR UPDATE`,
          [tagihanId, user.mahasiswaId],
        );
        if (!t) throw new GagalAksi("Tagihan tidak ditemukan.");
        if (t.status === "lunas") throw new GagalAksi("Tagihan sudah lunas.");
        if (Number(t.menunggu) > 0) throw new GagalAksi("Masih ada pengajuan untuk tagihan ini yang sedang diproses.");
        if (jenis === "cicilan" && Number(t.termin) > 0) throw new GagalAksi("Tagihan ini sudah dicicil.");
        if (jenis === "keringanan" && diminta! >= Number(t.jumlah)) throw new GagalAksi("Nominal yang dimohonkan harus lebih kecil dari tagihan.");
        await conn.execute(
          `INSERT INTO pengajuan_keringanan (tagihan_id, jenis, alasan, jumlah_termin, nominal_diminta, berkas, berkas_tipe, berkas_nama_asli)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [t.id, jenis, alasan, termin, diminta, disimpan?.berkas ?? null, disimpan?.tipe ?? null, disimpan?.namaAsli ?? null],
        );
        await catatAudit(user.userId, "keringanan_ajukan", keteranganAuditTagihan(t.no_tagihan, `Pengajuan ${LABEL[jenis]}`), conn);
        return `Pengajuan ${LABEL[jenis]} terkirim dan akan diproses Bagian Keuangan.`;
      }),
    );
    if (hasil.error && disimpan) await hapusBukti(disimpan.berkas);
    return hasil;
  } catch (e) {
    if (disimpan) await hapusBukti(disimpan.berkas);
    throw e;
  }
}

/**
 * Admin Keuangan (atau pimpinan) memutuskan pengajuan (SD-S4-08):
 * cicilan → termin terbentuk; keringanan → nominal baru; dispensasi → KRS dibuka tanpa syarat bayar.
 */
export async function putuskanKeringanan(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("keringanan", "A");
  return jalankan(async () => {
    const id = idDari(formData);
    const setuju = formData.get("keputusan") === "setuju";
    const catatan = teks(formData, "catatan", 255);
    if (!setuju && catatan.length < 5) throw new GagalAksi("Tulis alasan penolakan (minimal 5 karakter).");
    return withTransaction(async (conn) => {
      const [[p]] = await conn.query<RowDataPacket[]>(
        `SELECT p.*, t.no_tagihan, t.jumlah, t.dibayar, t.status AS status_tagihan, t.mahasiswa_id, m.user_id,
                (SELECT COUNT(*) FROM tagihan_termin tt WHERE tt.tagihan_id = t.id) AS termin
           FROM pengajuan_keringanan p JOIN tagihan t ON t.id = p.tagihan_id JOIN mahasiswa m ON m.id = t.mahasiswa_id
          WHERE p.id = ? FOR UPDATE`,
        [id],
      );
      if (!p || p.status !== "diajukan") throw new GagalAksi("Pengajuan tidak ditemukan atau sudah diproses.");
      const jenis = p.jenis as Jenis;
      let hasil = "";
      let nominalBaru: number | null = null;
      if (setuju) {
        if (jenis === "cicilan") {
          const n = Number(formData.get("jumlah_termin") || p.jumlah_termin);
          const mulai = tanggal(formData, "mulai");
          if (!mulai) throw new GagalAksi("Isi jatuh tempo cicilan pertama.");
          if (Number(p.termin) > 0 || Number(p.dibayar) > 0) throw new GagalAksi("Cicilan hanya untuk tagihan yang belum dibayar (BR-SD-13).");
          const maks = Number((await getPengaturan()).cicilan_maks_termin) || 6;
          if (!(n >= 2 && n <= maks)) throw new GagalAksi(`Jumlah termin 2–${maks}.`);
          await bentukTermin(conn, p.tagihan_id, Number(p.jumlah), n, mulai);
          hasil = `${n} cicilan bulanan`;
        } else if (jenis === "keringanan") {
          nominalBaru = Number(String(formData.get("nominal_baru") ?? "").replace(/\D/g, ""));
          if (!(nominalBaru >= 0 && nominalBaru < Number(p.jumlah))) throw new GagalAksi("Nominal baru harus lebih kecil dari tagihan.");
          if (Number(p.termin) > 0) throw new GagalAksi("Gabungkan cicilan dulu sebelum memberi keringanan nominal.");
          if (nominalBaru < Number(p.dibayar)) throw new GagalAksi("Nominal baru lebih kecil dari yang sudah dibayar.");
          await conn.execute("INSERT INTO tagihan_komponen (tagihan_id, nama, jumlah) VALUES (?, 'Keringanan UKT', ?)", [
            p.tagihan_id,
            nominalBaru - Number(p.jumlah),
          ]);
          await conn.execute(
            "UPDATE tagihan SET jumlah = ?, status = IF(dibayar >= ? AND ? > 0, 'lunas', status) WHERE id = ?",
            [nominalBaru, nominalBaru, nominalBaru, p.tagihan_id],
          );
          hasil = `tagihan menjadi ${formatRupiah(nominalBaru)}`;
        } else {
          await conn.execute("UPDATE mahasiswa SET dispensasi_krs = 1 WHERE id = ?", [p.mahasiswa_id]);
          const jt = tanggal(formData, "jatuh_tempo_baru");
          if (jt) await conn.execute("UPDATE tagihan SET jatuh_tempo = ? WHERE id = ? AND NOT EXISTS (SELECT 1 FROM tagihan_termin WHERE tagihan_id = ?)", [jt, p.tagihan_id, p.tagihan_id]);
          hasil = `KRS dibuka${jt ? `, jatuh tempo baru ${jt}` : ""}`;
        }
        await perbaruiAksesKrs(conn, p.mahasiswa_id);
      }
      await conn.execute(
        "UPDATE pengajuan_keringanan SET status = ?, catatan_keputusan = ?, nominal_baru = ?, diproses_oleh = ?, diproses_at = NOW() WHERE id = ?",
        [setuju ? "disetujui" : "ditolak", catatan || null, nominalBaru, user.userId, id],
      );
      await kirimNotifikasi(conn, {
        userId: p.user_id,
        judul: `Pengajuan ${LABEL[jenis]} ${setuju ? "Disetujui" : "Ditolak"}`,
        pesan: setuju ? `Disetujui: ${hasil}.${catatan ? ` ${catatan}` : ""}` : `Alasan: ${catatan}`,
        tipe: setuju ? "info" : "peringatan",
        tautan: "/keuangan/keringanan",
        kanal: ["email"],
      });
      await catatAudit(user.userId, setuju ? "tagihan_keringanan_setuju" : "tagihan_keringanan_tolak", keteranganAuditTagihan(p.no_tagihan, `${LABEL[jenis]}: ${setuju ? hasil : catatan}`), conn);
      return setuju ? `Pengajuan disetujui: ${hasil}.` : "Pengajuan ditolak.";
    });
  });
}

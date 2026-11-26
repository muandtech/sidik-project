"use server";

import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { GagalAksi, idDari, jalankan, tanggal, teks, wajib, type AksiState } from "@/lib/aksi";
import { perbaruiAksesKrs } from "@/lib/akses-krs";
import { catatAudit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { formatRupiah, formatTanggal } from "@/lib/format";
import { kirimNotifikasi } from "@/lib/notifikasi";
import { requireIzin } from "@/lib/rbac";
import { hitungPratinjau } from "@/lib/tarif";
import type { TahunAkademik } from "@/lib/akademik";

function nominal(formData: FormData, key: string, label: string) {
  const n = Number(String(formData.get(key) ?? "").replace(/[.\s]/g, ""));
  if (!Number.isInteger(n) || n < 0 || n > 1_000_000_000) throw new GagalAksi(`${label} harus berupa angka rupiah.`);
  return n;
}

export async function tambahGolongan(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("tagihan", "C");
  return jalankan(async () => {
    const kode = wajib(formData, "kode", "Kode", 10).toUpperCase();
    const nama = wajib(formData, "nama", "Nama golongan", 80);
    return withTransaction(async (conn) => {
      await conn.execute("INSERT INTO golongan_ukt (kode, nama) VALUES (?, ?)", [kode, nama]);
      await catatAudit(user.userId, "tarif_golongan", `+ ${kode}`, conn);
      return `Golongan ${kode} ditambahkan.`;
    });
  });
}

/** FR-KEU-01: tarif per prodi, angkatan, golongan. Baris baru menggantikan tarif lama; riwayat tetap tersimpan. */
export async function simpanTarif(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("tagihan", "U");
  return jalankan(async () => {
    const prodi = idDari(formData, "prodi_id");
    const golongan = idDari(formData, "golongan_id");
    const angkatan = Number(formData.get("angkatan"));
    if (!Number.isInteger(angkatan) || angkatan < 2000 || angkatan > 2100) throw new GagalAksi("Angkatan tidak valid.");
    const n = nominal(formData, "nominal", "Nominal UKT");
    return withTransaction(async (conn) => {
      const [[lama]] = await conn.query<RowDataPacket[]>(
        "SELECT nominal FROM tarif_ukt WHERE prodi_id = ? AND angkatan = ? AND golongan_id = ? ORDER BY berlaku_sejak DESC, id DESC LIMIT 1",
        [prodi, angkatan, golongan],
      );
      await conn.execute("INSERT INTO tarif_ukt (prodi_id, angkatan, golongan_id, nominal, dibuat_oleh) VALUES (?, ?, ?, ?, ?)", [
        prodi,
        angkatan,
        golongan,
        n,
        user.userId,
      ]);
      await catatAudit(user.userId, "tarif_ukt", `prodi #${prodi} angkatan ${angkatan} golongan #${golongan}`, conn, {
        lama: lama ? { nominal: lama.nominal } : null,
        baru: { nominal: n },
      });
      return `Tarif disimpan: ${formatRupiah(n)}. Tagihan yang sudah terbit tidak berubah.`;
    });
  });
}

/** FR-KEU-03: jenis biaya selain UKT. */
export async function simpanJenisBiaya(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const id = Number(formData.get("id")) || null;
  const user = await requireIzin("tagihan", id ? "U" : "C");
  return jalankan(async () => {
    const kode = wajib(formData, "kode", "Kode", 20).toUpperCase();
    const nama = wajib(formData, "nama", "Nama biaya", 80);
    const n = nominal(formData, "nominal", "Nominal");
    const semesterTeks = teks(formData, "semester", 2);
    const semester = semesterTeks ? Number(semesterTeks) : null;
    if (semester !== null && !(semester >= 1 && semester <= 14)) throw new GagalAksi("Semester 1–14 atau kosong.");
    const aktif = formData.get("aktif") === "0" ? 0 : 1;
    return withTransaction(async (conn) => {
      if (id) {
        await conn.execute("UPDATE jenis_biaya SET kode = ?, nama = ?, nominal = ?, semester = ?, aktif = ? WHERE id = ?", [kode, nama, n, semester, aktif, id]);
      } else {
        await conn.execute("INSERT INTO jenis_biaya (kode, nama, nominal, semester) VALUES (?, ?, ?, ?)", [kode, nama, n, semester]);
      }
      await catatAudit(user.userId, "tarif_jenis_biaya", `${kode} ${formatRupiah(n)}`, conn);
      return id ? "Jenis biaya diperbarui." : "Jenis biaya ditambahkan.";
    });
  });
}

/** FR-KEU-02: penetapan golongan UKT untuk banyak mahasiswa sekaligus. */
export async function tetapkanGolongan(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("tagihan", "U");
  return jalankan(async () => {
    const golongan = idDari(formData, "golongan_id");
    const ids = formData.getAll("mahasiswa_id").map(Number).filter((n) => Number.isInteger(n) && n > 0);
    if (ids.length === 0) throw new GagalAksi("Centang minimal satu mahasiswa.");
    return withTransaction(async (conn) => {
      const [hasil] = await conn.query<ResultSetHeader>("UPDATE mahasiswa SET golongan_ukt_id = ? WHERE id IN (?)", [golongan, ids]);
      await catatAudit(user.userId, "tarif_golongan_mhs", `${hasil.affectedRows} mahasiswa → golongan #${golongan}`, conn, { baru: { golongan, ids } });
      return `Golongan ditetapkan untuk ${hasil.affectedRows} mahasiswa.`;
    });
  });
}

/** FR-KEU-02: impor golongan dari CSV berkolom nim;golongan. */
export async function imporGolongan(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("tagihan", "U");
  return jalankan(async () => {
    const berkas = formData.get("berkas");
    if (!(berkas instanceof File) || berkas.size === 0) throw new GagalAksi("Pilih berkas CSV.");
    const baris = (await berkas.text()).replace(/^﻿/, "").split(/\r?\n/).map((b) => b.split(/[;,]/).map((x) => x.trim()));
    const header = (baris.shift() ?? []).map((h) => h.toLowerCase());
    const iNim = header.indexOf("nim");
    const iGol = header.indexOf("golongan");
    if (iNim < 0 || iGol < 0) throw new GagalAksi("Baris judul harus memuat kolom nim dan golongan.");
    return withTransaction(async (conn) => {
      const [gol] = await conn.query<RowDataPacket[]>("SELECT id, kode FROM golongan_ukt");
      const peta = new Map(gol.map((g) => [String(g.kode).toUpperCase(), g.id]));
      let ok = 0;
      const gagal: string[] = [];
      for (const [i, b] of baris.entries()) {
        if (!b[iNim]) continue;
        const g = peta.get((b[iGol] ?? "").toUpperCase());
        if (!g) {
          gagal.push(`baris ${i + 2}: golongan "${b[iGol] ?? ""}" tidak dikenal`);
          continue;
        }
        const [h] = await conn.execute<ResultSetHeader>("UPDATE mahasiswa SET golongan_ukt_id = ? WHERE nim = ?", [g, b[iNim]]);
        if (h.affectedRows) ok++;
        else gagal.push(`baris ${i + 2}: NIM ${b[iNim]} tidak ditemukan`);
      }
      await catatAudit(user.userId, "tarif_golongan_impor", `${ok} berhasil, ${gagal.length} gagal`, conn);
      return `${ok} mahasiswa diperbarui.${gagal.length ? ` Gagal: ${gagal.slice(0, 10).join("; ")}${gagal.length > 10 ? "; …" : ""}` : ""}`;
    });
  });
}

/** SD-S4-02: membuat draf tagihan semester massal dari pratinjau; mahasiswa yang sudah punya tagihan dilewati. */
export async function buatDrafTagihan(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("tagihan", "C");
  return jalankan(async () => {
    const taId = idDari(formData, "tahun_akademik_id");
    const jatuhTempo = tanggal(formData, "jatuh_tempo");
    if (!jatuhTempo) throw new GagalAksi("Jatuh tempo wajib diisi.");
    const biaya = formData.getAll("jenis_biaya").map(Number).filter(Boolean);
    return withTransaction(async (conn) => {
      const [[ta]] = await conn.query<(TahunAkademik & RowDataPacket)[]>("SELECT * FROM tahun_akademik WHERE id = ?", [taId]);
      if (!ta) throw new GagalAksi("Tahun akademik tidak ditemukan.");
      const pratinjau = await hitungPratinjau(ta, biaya);
      let dibuat = 0;
      for (const p of pratinjau.filter((x) => !x.sudahAda && !x.masalah && x.total > 0)) {
        const jenis = p.status_akademik === "cuti" ? "Biaya Cuti Akademik" : p.komponen.length > 1 ? "UKT & Biaya Lain" : "UKT / SPP Tetap";
        const [h] = await conn.execute<ResultSetHeader>(
          `INSERT INTO tagihan (no_tagihan, mahasiswa_id, semester_ke, periode, tahun_akademik, tahun_akademik_id, jenis_pembayaran,
                                jumlah, jatuh_tempo, status_terbit)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'draf')`,
          [`TGH-${ta.kode}-${p.nim}`, p.mahasiswa_id, p.semester, ta.periode, ta.tahun, ta.id, jenis, p.total, jatuhTempo],
        );
        for (const k of p.komponen) {
          await conn.execute("INSERT INTO tagihan_komponen (tagihan_id, nama, jumlah) VALUES (?, ?, ?)", [h.insertId, k.nama, k.jumlah]);
        }
        dibuat++;
      }
      await catatAudit(user.userId, "tagihan_generate", `${ta.kode}: ${dibuat} draf`, conn);
      const lewat = pratinjau.filter((x) => x.masalah).length;
      return `${dibuat} draf tagihan dibuat.${lewat ? ` ${lewat} mahasiswa dilewati karena golongan/tarif belum lengkap.` : ""} Periksa lalu terbitkan.`;
    });
  });
}

/** Draf dapat dikoreksi nominal komponennya (SD-S4-02). */
export async function koreksiDraf(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("tagihan", "U");
  return jalankan(async () => {
    const id = idDari(formData);
    return withTransaction(async (conn) => {
      const [[t]] = await conn.query<RowDataPacket[]>("SELECT no_tagihan, status_terbit FROM tagihan WHERE id = ? FOR UPDATE", [id]);
      if (!t || t.status_terbit !== "draf") throw new GagalAksi("Hanya tagihan draf yang dapat dikoreksi.");
      const [komp] = await conn.query<RowDataPacket[]>("SELECT id, nama, jumlah FROM tagihan_komponen WHERE tagihan_id = ?", [id]);
      for (const k of komp) {
        const v = formData.get(`komponen_${k.id}`);
        if (v !== null) await conn.execute("UPDATE tagihan_komponen SET jumlah = ? WHERE id = ?", [nominal(formData, `komponen_${k.id}`, k.nama), k.id]);
      }
      await conn.execute("UPDATE tagihan SET jumlah = (SELECT SUM(jumlah) FROM tagihan_komponen WHERE tagihan_id = ?) WHERE id = ?", [id, id]);
      await catatAudit(user.userId, "tagihan_koreksi_draf", t.no_tagihan, conn, { lama: komp });
      return "Draf dikoreksi.";
    });
  });
}

export async function hapusDraf(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("tagihan", "D");
  return jalankan(async () => {
    const id = idDari(formData);
    return withTransaction(async (conn) => {
      const [h] = await conn.execute<ResultSetHeader>("DELETE FROM tagihan WHERE id = ? AND status_terbit = 'draf'", [id]);
      if (!h.affectedRows) throw new GagalAksi("Hanya tagihan draf yang dapat dihapus.");
      await catatAudit(user.userId, "tagihan_hapus_draf", `tagihan #${id}`, conn);
      return "Draf dihapus.";
    });
  });
}

/** Menerbitkan draf: mahasiswa menerima notifikasi (in-app, email, WhatsApp) dan tagihan tampil di portal. */
export async function terbitkanDraf(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("tagihan", "A");
  return jalankan(async () => {
    const ids = formData.getAll("id").map(Number).filter((n) => Number.isInteger(n) && n > 0);
    if (ids.length === 0) throw new GagalAksi("Pilih minimal satu draf.");
    return withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>(
        `SELECT t.id, t.mahasiswa_id, t.jumlah, t.jatuh_tempo, t.periode, t.tahun_akademik, m.user_id
           FROM tagihan t JOIN mahasiswa m ON m.id = t.mahasiswa_id WHERE t.id IN (?) AND t.status_terbit = 'draf' FOR UPDATE`,
        [ids],
      );
      for (const t of rows) {
        await conn.execute("UPDATE tagihan SET status_terbit = 'terbit', diterbitkan_at = NOW() WHERE id = ?", [t.id]);
        await kirimNotifikasi(conn, {
          userId: t.user_id,
          judul: `Tagihan ${t.periode} ${t.tahun_akademik} Terbit`,
          pesan: `Tagihan sebesar ${formatRupiah(t.jumlah)} jatuh tempo ${formatTanggal(t.jatuh_tempo)}.`,
          tipe: "peringatan",
          tautan: "/keuangan",
          kanal: ["email", "whatsapp"],
        });
        await perbaruiAksesKrs(conn, t.mahasiswa_id);
      }
      await catatAudit(user.userId, "tagihan_terbit", `${rows.length} tagihan`, conn);
      return `${rows.length} tagihan diterbitkan dan mahasiswa telah diberi tahu.`;
    });
  });
}

/** Tagihan terbit hanya dapat dibatalkan dengan alasan dan selama belum ada pembayaran (BR-SD-10). */
export async function batalkanTerbit(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("tagihan", "U");
  return jalankan(async () => {
    const id = idDari(formData);
    const alasan = teks(formData, "alasan", 255);
    if (alasan.length < 5) throw new GagalAksi("Alasan pembatalan wajib diisi (minimal 5 karakter).");
    return withTransaction(async (conn) => {
      const [[t]] = await conn.query<RowDataPacket[]>(
        `SELECT t.no_tagihan, t.status_terbit, t.dibayar, t.mahasiswa_id, m.user_id,
                (SELECT COUNT(*) FROM tagihan_termin tt WHERE tt.tagihan_id = t.id AND tt.status = 'lunas') AS termin_lunas
           FROM tagihan t JOIN mahasiswa m ON m.id = t.mahasiswa_id WHERE t.id = ? FOR UPDATE`,
        [id],
      );
      if (!t || t.status_terbit !== "terbit") throw new GagalAksi("Tagihan tidak dalam status terbit.");
      if (Number(t.dibayar) > 0 || Number(t.termin_lunas) > 0) {
        throw new GagalAksi("Tagihan sudah dibayar sebagian; koreksi pembayaran dulu (BR-SD-10).");
      }
      await conn.execute("UPDATE tagihan SET status_terbit = 'batal', alasan_batal = ? WHERE id = ?", [alasan, id]);
      await conn.execute("UPDATE konfirmasi_pembayaran SET status = 'ditolak', alasan_tolak = 'Tagihan dibatalkan' WHERE tagihan_id = ? AND status = 'menunggu'", [id]);
      await perbaruiAksesKrs(conn, t.mahasiswa_id);
      await kirimNotifikasi(conn, { userId: t.user_id, judul: "Tagihan Dibatalkan", pesan: `${t.no_tagihan} dibatalkan. Alasan: ${alasan}`, tipe: "info", tautan: "/keuangan" });
      await catatAudit(user.userId, "tagihan_batal", `${t.no_tagihan} · ${alasan}`, conn);
      return "Tagihan dibatalkan.";
    });
  });
}

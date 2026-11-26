"use server";

import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { GagalAksi, idDari, jalankan, teks, type AksiState } from "@/lib/aksi";
import { catatAudit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { MASTER, buatAkun, resolveOpsi, type EntitasMaster, type JenisMaster, type NilaiData } from "@/lib/master";
import { requireIzin } from "@/lib/rbac";

function entitas(formData: FormData): [JenisMaster, EntitasMaster] {
  const jenis = String(formData.get("_jenis")) as JenisMaster;
  if (!(jenis in MASTER)) throw new GagalAksi("Jenis data tidak dikenal.");
  return [jenis, MASTER[jenis]];
}

/** Membaca & memvalidasi isian sesuai definisi field; nilai select harus salah satu opsinya. */
async function bacaData(def: EntitasMaster, formData: FormData) {
  const data: NilaiData = {};
  for (const f of def.fields) {
    const nilai = teks(formData, f.name, f.max ?? 255);
    if (!nilai) {
      if (f.required) throw new GagalAksi(`${f.label} wajib diisi.`);
      data[f.name] = null;
      continue;
    }
    if (f.type === "number") {
      const n = Number(nilai);
      if (!Number.isInteger(n) || (f.min !== undefined && n < f.min) || (f.max !== undefined && n > f.max)) {
        throw new GagalAksi(`${f.label} harus bilangan bulat ${f.min ?? ""}–${f.max ?? ""}.`);
      }
      data[f.name] = n;
    } else if (f.type === "select") {
      const opsi = await resolveOpsi(f);
      if (!opsi.some((o) => String(o.value) === nilai)) throw new GagalAksi(`Pilihan ${f.label} tidak valid.`);
      data[f.name] = nilai;
    } else if (f.type === "email") {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nilai)) throw new GagalAksi(`${f.label} tidak valid.`);
      data[f.name] = nilai.toLowerCase();
    } else {
      data[f.name] = nilai;
    }
  }
  return data;
}

/** Tambah (tanpa id) atau ubah (dengan id) satu baris data master. */
export async function simpanMaster(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const id = Number(formData.get("id")) || null;
  const user = await requireIzin("master", id ? "U" : "C");
  return jalankan(async () => {
    const [jenis, def] = entitas(formData);
    const data = await bacaData(def, formData);
    return withTransaction(async (conn) => {
      if (id) {
        const [[lama]] = await conn.query<RowDataPacket[]>(`SELECT * FROM ${def.tabel} WHERE id = ? FOR UPDATE`, [id]);
        if (!lama) throw new GagalAksi("Data tidak ditemukan.");
        const kolom = Object.keys(data);
        await conn.execute(`UPDATE ${def.tabel} SET ${kolom.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`, [
          ...kolom.map((k) => data[k]),
          id,
        ]);
        if (jenis === "mahasiswa" && lama.status_akademik !== data.status_akademik) {
          await conn.execute(
            "INSERT INTO riwayat_status_mahasiswa (mahasiswa_id, status_lama, status_baru, tanggal_efektif, alasan, oleh) VALUES (?, ?, ?, CURDATE(), 'Diubah lewat master data', ?)",
            [id, lama.status_akademik, data.status_akademik, user.userId],
          );
        }
        // Nama & email akun ikut diperbarui untuk mahasiswa/dosen.
        if ((jenis === "mahasiswa" || jenis === "dosen") && lama.user_id) {
          await conn.execute("UPDATE users SET nama = ?, email = ? WHERE id = ?", [
            data.nama,
            jenis === "mahasiswa" ? data.email_kampus : data.email,
            lama.user_id,
          ]);
        }
        await def.setelahUbah?.(conn, id, data);
        await catatAudit(user.userId, `master_ubah`, `${def.judul} #${id}`, conn, { lama, baru: data });
        return `${def.judul} berhasil diperbarui.`;
      }
      const tambahan = (await def.sebelumTambah?.(conn, data)) ?? {};
      const semua = { ...data, ...tambahan };
      const kolom = Object.keys(semua);
      const [hasil] = await conn.execute<ResultSetHeader>(
        `INSERT INTO ${def.tabel} (${kolom.join(", ")}) VALUES (${kolom.map(() => "?").join(", ")})`,
        kolom.map((k) => semua[k]),
      );
      await def.setelahUbah?.(conn, hasil.insertId, data);
      await catatAudit(user.userId, `master_tambah`, `${def.judul} #${hasil.insertId}`, conn, { baru: semua });
      return `${def.judul} berhasil ditambahkan.${def.catatanTambah ? ` ${def.catatanTambah}` : ""}`;
    });
  });
}

/** Menghapus data yang belum dipakai; data yang sudah dirujuk hanya boleh dinonaktifkan. */
export async function hapusMaster(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("master", "D");
  return jalankan(async () => {
    const [, def] = entitas(formData);
    const id = idDari(formData);
    try {
      return await withTransaction(async (conn) => {
        const [[lama]] = await conn.query<RowDataPacket[]>(`SELECT * FROM ${def.tabel} WHERE id = ?`, [id]);
        if (!lama) throw new GagalAksi("Data tidak ditemukan.");
        await conn.execute(`DELETE FROM ${def.tabel} WHERE id = ?`, [id]);
        await catatAudit(user.userId, "master_hapus", `${def.judul} #${id}`, conn, { lama });
        return `${def.judul} dihapus.`;
      });
    } catch (error) {
      if (error && typeof error === "object" && "errno" in error && (error.errno === 1451 || error.errno === 1217)) {
        throw new GagalAksi(`${def.judul} sudah dipakai data lain sehingga tidak dapat dihapus. Nonaktifkan saja.`);
      }
      throw error;
    }
  });
}

export async function ubahStatusAktif(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("master", "U");
  return jalankan(async () => {
    const [jenis, def] = entitas(formData);
    if (jenis === "mahasiswa") throw new GagalAksi("Ubah status mahasiswa lewat kolom Status.");
    const id = idDari(formData);
    const aktif = formData.get("aktif") === "1" ? 1 : 0;
    return withTransaction(async (conn) => {
      const [hasil] = await conn.execute<ResultSetHeader>(`UPDATE ${def.tabel} SET aktif = ? WHERE id = ?`, [aktif, id]);
      if (hasil.affectedRows === 0) throw new GagalAksi("Data tidak ditemukan.");
      // Dosen nonaktif → akun ikut dinonaktifkan (FR-SSO-05 mencabut akses E-Learning).
      if (jenis === "dosen") {
        await conn.execute("UPDATE users u JOIN dosen d ON d.user_id = u.id SET u.status = ? WHERE d.id = ?", [
          aktif ? "aktif" : "nonaktif",
          id,
        ]);
      }
      await catatAudit(user.userId, "master_status", `${def.judul} #${id} → ${aktif ? "aktif" : "nonaktif"}`, conn);
      return `${def.judul} ${aktif ? "diaktifkan" : "dinonaktifkan"}.`;
    });
  });
}

/** BR-SD-04: menambah prasyarat mata kuliah (harus dalam kurikulum yang sama, tidak boleh diri sendiri). */
export async function tambahPrasyarat(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("master", "U");
  return jalankan(async () => {
    const mk = idDari(formData, "mk_id");
    const pra = idDari(formData, "prasyarat_mk_id");
    const nilaiMin = teks(formData, "nilai_min", 2) || "D";
    if (mk === pra) throw new GagalAksi("Mata kuliah tidak dapat menjadi prasyarat dirinya sendiri.");
    return withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>("SELECT id, kurikulum_id FROM mata_kuliah WHERE id IN (?, ?)", [mk, pra]);
      if (rows.length !== 2 || rows[0].kurikulum_id !== rows[1].kurikulum_id) {
        throw new GagalAksi("Prasyarat harus berasal dari kurikulum yang sama.");
      }
      const [[skala]] = await conn.query<RowDataPacket[]>("SELECT huruf FROM skala_nilai WHERE huruf = ?", [nilaiMin]);
      if (!skala) throw new GagalAksi("Nilai minimal tidak ada di skala nilai.");
      await conn.execute(
        "INSERT INTO prasyarat_mk (mk_id, prasyarat_mk_id, nilai_min) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE nilai_min = VALUES(nilai_min)",
        [mk, pra, nilaiMin],
      );
      await catatAudit(user.userId, "master_prasyarat", `MK #${mk} prasyarat #${pra} min ${nilaiMin}`, conn);
      return "Prasyarat disimpan.";
    });
  });
}

export async function hapusPrasyarat(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("master", "U");
  return jalankan(async () => {
    const mk = idDari(formData, "mk_id");
    const pra = idDari(formData, "prasyarat_mk_id");
    return withTransaction(async (conn) => {
      await conn.execute("DELETE FROM prasyarat_mk WHERE mk_id = ? AND prasyarat_mk_id = ?", [mk, pra]);
      await catatAudit(user.userId, "master_prasyarat", `MK #${mk} prasyarat #${pra} dihapus`, conn);
      return "Prasyarat dihapus.";
    });
  });
}

/** Menetapkan Dosen PA untuk banyak mahasiswa sekaligus (FR-AK-06, SD-S2-06). */
export async function tetapkanDosenPa(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("master", "U");
  return jalankan(async () => {
    const dosen = idDari(formData, "dosen_pa_id");
    const ids = formData.getAll("mahasiswa_id").map(Number).filter((n) => Number.isInteger(n) && n > 0);
    if (ids.length === 0) throw new GagalAksi("Centang minimal satu mahasiswa.");
    return withTransaction(async (conn) => {
      const [hasil] = await conn.query<ResultSetHeader>("UPDATE mahasiswa SET dosen_pa_id = ? WHERE id IN (?)", [dosen, ids]);
      await catatAudit(user.userId, "master_dosen_pa", `${hasil.affectedRows} mahasiswa → dosen #${dosen}`, conn, {
        baru: { dosen_pa_id: dosen, mahasiswa: ids },
      });
      return `Dosen PA ditetapkan untuk ${hasil.affectedRows} mahasiswa.`;
    });
  });
}

export type HasilImpor = AksiState & { gagal?: { baris: number; alasan: string }[] };

/** Memecah CSV sederhana (koma atau titik koma, tanda kutip ganda). */
function parseCsv(isi: string) {
  const baris = isi.replace(/^﻿/, "").split(/\r?\n/).filter((b) => b.trim());
  const pemisah = (baris[0]?.match(/;/g)?.length ?? 0) > (baris[0]?.match(/,/g)?.length ?? 0) ? ";" : ",";
  return baris.map((b) => {
    const sel: string[] = [];
    let cur = "";
    let kutip = false;
    for (let i = 0; i < b.length; i++) {
      const c = b[i];
      if (c === '"') {
        if (kutip && b[i + 1] === '"') {
          cur += '"';
          i++;
        } else kutip = !kutip;
      } else if (c === pemisah && !kutip) {
        sel.push(cur.trim());
        cur = "";
      } else cur += c;
    }
    sel.push(cur.trim());
    return sel;
  });
}

/**
 * Impor massal mahasiswa/dosen dari CSV (FR-AK-03, SD-S2-06). Excel dapat disimpan sebagai CSV.
 * Setiap baris diproses terpisah; baris gagal dilaporkan tanpa membatalkan baris lain. Akun login dibuat otomatis.
 */
export async function imporMaster(_prev: HasilImpor, formData: FormData): Promise<HasilImpor> {
  const user = await requireIzin("master", "C");
  const jenis = String(formData.get("_jenis"));
  if (jenis !== "mahasiswa" && jenis !== "dosen") return { error: "Impor hanya untuk mahasiswa atau dosen." };
  const berkas = formData.get("berkas");
  if (!(berkas instanceof File) || berkas.size === 0) return { error: "Pilih berkas CSV." };
  if (berkas.size > 2 * 1024 * 1024) return { error: "Berkas maksimal 2 MB." };

  const rows = parseCsv(await berkas.text());
  const header = (rows.shift() ?? []).map((h) => h.toLowerCase().trim());
  // Kolom wajib template impor (prodi ditulis sebagai kode prodi, bukan id).
  const wajib = jenis === "mahasiswa" ? ["nim", "nama", "prodi", "angkatan", "email_kampus"] : ["nidn", "nama", "email"];
  const kurang = wajib.filter((k) => !header.includes(k));
  if (kurang.length) return { error: `Kolom wajib tidak ada di baris judul: ${kurang.join(", ")}.` };
  if (rows.length === 0) return { error: "Berkas tidak berisi data." };
  if (rows.length > 5000) return { error: "Maksimal 5.000 baris per impor." };

  // Referensi untuk kolom berbentuk kode (prodi = kode prodi, dosen_pa = NIDN).
  const gagal: { baris: number; alasan: string }[] = [];
  let berhasil = 0;
  await withTransaction(async (conn) => {
    const [prodi] = await conn.query<RowDataPacket[]>("SELECT id, kode FROM prodi");
    const [dosen] = await conn.query<RowDataPacket[]>("SELECT id, nidn FROM dosen");
    const prodiId = new Map(prodi.map((p) => [String(p.kode).toLowerCase(), p.id]));
    const dosenId = new Map(dosen.map((d) => [String(d.nidn), d.id]));

    for (const [i, sel] of rows.entries()) {
      const nomor = i + 2;
      const r = Object.fromEntries(header.map((h, j) => [h, sel[j] ?? ""]));
      try {
        await conn.query("SAVEPOINT baris");
        if (jenis === "mahasiswa") {
          const pid = prodiId.get((r.prodi ?? "").toLowerCase());
          if (!r.nim || !r.nama || !r.email_kampus) throw new Error("nim, nama, dan email_kampus wajib diisi");
          if (!pid) throw new Error(`kode prodi "${r.prodi ?? ""}" tidak dikenal`);
          const angkatan = Number(r.angkatan);
          if (!Number.isInteger(angkatan) || angkatan < 2000) throw new Error("angkatan tidak valid");
          const userId = await buatAkun(conn, { username: r.nim, email: r.email_kampus.toLowerCase(), role: "mahasiswa", nama: r.nama });
          await conn.execute(
            `INSERT INTO mahasiswa (user_id, nim, nama, prodi_id, angkatan, semester, dosen_pa_id, status_akademik, jenis_kelamin, email_kampus, no_hp)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'aktif', ?, ?, ?)`,
            [
              userId,
              r.nim,
              r.nama.slice(0, 120),
              pid,
              angkatan,
              Number(r.semester) || 1,
              dosenId.get(r.dosen_pa ?? r.nidn_pa ?? "") ?? null,
              ["L", "P"].includes((r.jenis_kelamin ?? "").toUpperCase()) ? r.jenis_kelamin.toUpperCase() : null,
              r.email_kampus.toLowerCase(),
              r.no_hp || null,
            ],
          );
        } else {
          if (!r.nidn || !r.nama || !r.email) throw new Error("nidn, nama, dan email wajib diisi");
          const userId = await buatAkun(conn, { username: r.nidn, email: r.email.toLowerCase(), role: "dosen", nama: r.nama });
          await conn.execute("INSERT INTO dosen (user_id, nidn, nama, prodi_id, jabatan, email, no_hp) VALUES (?, ?, ?, ?, ?, ?, ?)", [
            userId,
            r.nidn,
            r.nama.slice(0, 120),
            prodiId.get((r.prodi ?? "").toLowerCase()) ?? null,
            r.jabatan || null,
            r.email.toLowerCase(),
            r.no_hp || null,
          ]);
        }
        await conn.query("RELEASE SAVEPOINT baris");
        berhasil++;
      } catch (error) {
        await conn.query("ROLLBACK TO SAVEPOINT baris");
        const pesan =
          error && typeof error === "object" && "code" in error && error.code === "ER_DUP_ENTRY"
            ? "NIM/NIDN atau email sudah terdaftar"
            : error instanceof Error
              ? error.message
              : "tidak valid";
        gagal.push({ baris: nomor, alasan: pesan });
      }
    }
    await catatAudit(user.userId, "master_impor", `${jenis}: ${berhasil} berhasil, ${gagal.length} gagal`, conn);
  });
  return {
    sukses: `${berhasil} baris berhasil diimpor${gagal.length ? `, ${gagal.length} baris gagal` : ""}. Password awal akun = NIM/NIDN.`,
    gagal,
    n: Date.now(),
  };
}

/** FR-AK-14: menyimpan ulang skala nilai (huruf, bobot, batas bawah angka) dari tabel isian. */
export async function simpanSkalaNilai(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("master", "U");
  return jalankan(async () => {
    const huruf = formData.getAll("huruf").map((h) => String(h).trim().toUpperCase());
    const bobot = formData.getAll("bobot").map(Number);
    const min = formData.getAll("min_angka").map(Number);
    const lulus = new Set(formData.getAll("lulus").map(String));
    const baris = huruf
      .map((h, i) => ({ h, b: bobot[i], m: min[i] }))
      .filter((r) => r.h);
    if (baris.length < 2) throw new GagalAksi("Minimal dua tingkat nilai.");
    for (const r of baris) {
      if (!/^[A-E][+-]?$/.test(r.h)) throw new GagalAksi(`Huruf "${r.h}" tidak valid (A–E, boleh + atau -).`);
      if (!(r.b >= 0 && r.b <= 4)) throw new GagalAksi(`Bobot ${r.h} harus 0–4.`);
      if (!(r.m >= 0 && r.m <= 100)) throw new GagalAksi(`Batas bawah ${r.h} harus 0–100.`);
    }
    if (new Set(baris.map((r) => r.h)).size !== baris.length) throw new GagalAksi("Huruf nilai tidak boleh ganda.");
    if (!baris.some((r) => r.m === 0)) throw new GagalAksi("Harus ada tingkat dengan batas bawah 0.");
    return withTransaction(async (conn) => {
      const [lama] = await conn.query<RowDataPacket[]>("SELECT * FROM skala_nilai");
      await conn.query("DELETE FROM skala_nilai");
      await conn.query("INSERT INTO skala_nilai (huruf, bobot, min_angka, lulus) VALUES ?", [
        baris.map((r) => [r.h, r.b, r.m, lulus.has(r.h) ? 1 : 0]),
      ]);
      await catatAudit(user.userId, "master_skala_nilai", "Skala nilai diperbarui", conn, { lama, baru: baris });
      return "Skala nilai disimpan. Nilai yang sudah dipublikasi tidak berubah.";
    });
  });
}

/** BR-SD-03: batas SKS berdasarkan IPS semester sebelumnya. */
export async function simpanAturanSks(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("master", "U");
  return jalankan(async () => {
    const ips = formData.getAll("ips_min").map((v) => String(v).trim());
    const sks = formData.getAll("maks_sks").map(Number);
    const baris = ips.map((v, i) => ({ ips: Number(v.replace(",", ".")), sks: sks[i], kosong: v === "" })).filter((r) => !r.kosong);
    for (const r of baris) {
      if (!(r.ips >= 0 && r.ips <= 4)) throw new GagalAksi("IPS minimal harus 0–4.");
      if (!Number.isInteger(r.sks) || r.sks < 1 || r.sks > 30) throw new GagalAksi("Maks SKS harus 1–30.");
    }
    if (!baris.some((r) => r.ips === 0)) throw new GagalAksi("Harus ada baris dengan IPS minimal 0.");
    if (new Set(baris.map((r) => r.ips)).size !== baris.length) throw new GagalAksi("IPS minimal tidak boleh ganda.");
    return withTransaction(async (conn) => {
      const [lama] = await conn.query<RowDataPacket[]>("SELECT * FROM aturan_sks");
      await conn.query("DELETE FROM aturan_sks");
      await conn.query("INSERT INTO aturan_sks (ips_min, maks_sks) VALUES ?", [baris.map((r) => [r.ips, r.sks])]);
      await catatAudit(user.userId, "master_aturan_sks", "Batas SKS diperbarui", conn, { lama, baru: baris });
      return "Batas SKS disimpan.";
    });
  });
}

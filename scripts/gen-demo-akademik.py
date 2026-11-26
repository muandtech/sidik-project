#!/usr/bin/env python3
"""Membuat bagian SIAKAD pada database/data-demo.sql (kurikulum, kelas, KRS, nilai, dsb.).

Jalankan: python3 scripts/gen-demo-akademik.py  → menulis database/data-demo-akademik.sql
IPK & SKS lulus mahasiswa dihitung di sini dari nilai yang dibuat, agar konsisten dengan aplikasi.
"""
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "database" / "data-demo-akademik.sql"

SKALA = [("A", 4.00, 85), ("A-", 3.75, 80), ("B+", 3.50, 75), ("B", 3.00, 70), ("B-", 2.75, 65),
         ("C+", 2.50, 60), ("C", 2.00, 55), ("D", 1.00, 45), ("E", 0.00, 0)]
LULUS = {"A", "A-", "B+", "B", "B-", "C+", "C", "D"}


def konversi(angka):
    for huruf, bobot, minimum in SKALA:
        if angka >= minimum:
            return huruf, bobot
    return "E", 0.0


# kurikulum_id: 1 = SI 2024, 2 = PAI 2024
MK = [
    # (kurikulum, kode, nama, sks, semester, jenis)
    (1, "SI101", "Pengantar Sistem Informasi", 3, 1, "wajib"),
    (1, "SI102", "Algoritma dan Pemrograman", 3, 1, "wajib"),
    (1, "SI103", "Matematika Diskrit", 3, 1, "wajib"),
    (1, "SI104", "Bahasa Indonesia", 2, 1, "wajib"),
    (1, "SI105", "Pendidikan Agama Islam", 2, 1, "wajib"),
    (1, "SI106", "Bahasa Inggris I", 2, 1, "wajib"),
    (1, "SI107", "Pancasila", 2, 1, "wajib"),
    (1, "SI201", "Struktur Data", 3, 2, "wajib"),
    (1, "SI202", "Basis Data", 3, 2, "wajib"),
    (1, "SI203", "Statistika", 3, 2, "wajib"),
    (1, "SI204", "Sistem Operasi", 3, 2, "wajib"),
    (1, "SI205", "Studi Al-Qur'an", 2, 2, "wajib"),
    (1, "SI206", "Bahasa Inggris II", 2, 2, "wajib"),
    (1, "SI207", "Kewarganegaraan", 2, 2, "wajib"),
    (1, "SI301", "Pemrograman Berorientasi Objek", 3, 3, "wajib"),
    (1, "SI302", "Analisis dan Perancangan SI", 3, 3, "wajib"),
    (1, "SI303", "Jaringan Komputer", 3, 3, "wajib"),
    (1, "SI304", "Pemrograman Web", 3, 3, "wajib"),
    (1, "SI305", "Manajemen Basis Data", 3, 3, "wajib"),
    (1, "SI306", "Fiqih Muamalah", 2, 3, "wajib"),
    (1, "SI307", "Bahasa Arab", 2, 3, "wajib"),
    (1, "SI401", "Rekayasa Perangkat Lunak", 3, 4, "wajib"),
    (1, "SI402", "Interaksi Manusia dan Komputer", 3, 4, "wajib"),
    (1, "SI403", "Sistem Informasi Manajemen", 3, 4, "wajib"),
    (1, "SI404", "Pemrograman Mobile", 3, 4, "wajib"),
    (1, "SI405", "Etika Profesi", 2, 4, "wajib"),
    (1, "SI406", "Akuntansi Dasar", 3, 4, "wajib"),
    (1, "SI501", "Pemrograman Web Lanjut", 3, 5, "wajib"),
    (1, "SI502", "Manajemen Proyek SI", 3, 5, "wajib"),
    (1, "SI503", "Keamanan Sistem Informasi", 3, 5, "wajib"),
    (1, "SI504", "Data Mining", 3, 5, "pilihan"),
    (1, "SI505", "Kewirausahaan Digital", 2, 5, "wajib"),
    (1, "SI506", "Metodologi Penelitian", 2, 5, "wajib"),
    (1, "SI507", "Bahasa Arab Akademik", 2, 5, "wajib"),
    (1, "SI601", "Audit Sistem Informasi", 3, 6, "wajib"),
    (1, "SI602", "E-Business", 3, 6, "pilihan"),
    (1, "SI701", "Kuliah Kerja Nyata", 4, 7, "wajib"),
    (1, "SI801", "Skripsi", 6, 8, "wajib"),
    (2, "PAI101", "Ulumul Qur'an", 2, 1, "wajib"),
    (2, "PAI102", "Ulumul Hadits", 2, 1, "wajib"),
    (2, "PAI103", "Pengantar Studi Islam", 3, 1, "wajib"),
    (2, "PAI104", "Bahasa Arab I", 3, 1, "wajib"),
    (2, "PAI105", "Ilmu Pendidikan", 3, 1, "wajib"),
    (2, "PAI106", "Pancasila", 2, 1, "wajib"),
    (2, "PAI201", "Tafsir Tarbawi", 3, 2, "wajib"),
    (2, "PAI202", "Hadits Tarbawi", 3, 2, "wajib"),
    (2, "PAI203", "Bahasa Arab II", 3, 2, "wajib"),
    (2, "PAI204", "Psikologi Pendidikan", 3, 2, "wajib"),
    (2, "PAI205", "Fiqih Ibadah", 3, 2, "wajib"),
    (2, "PAI301", "Metodologi Pembelajaran PAI", 3, 3, "wajib"),
    (2, "PAI302", "Pengembangan Kurikulum", 3, 3, "wajib"),
    (2, "PAI303", "Sejarah Peradaban Islam", 3, 3, "wajib"),
    (2, "PAI304", "Akhlak Tasawuf", 2, 3, "wajib"),
    (2, "PAI305", "Fiqih Muamalah", 3, 3, "wajib"),
    (2, "PAI306", "Statistik Pendidikan", 3, 3, "wajib"),
]
MK_ID = {m[1]: i + 1 for i, m in enumerate(MK)}
MK_BY = {m[1]: m for m in MK}

PRASYARAT = [("SI201", "SI102", "C"), ("SI301", "SI201", "C"), ("SI302", "SI101", "C"), ("SI304", "SI102", "C"),
             ("SI305", "SI202", "C"), ("SI501", "SI304", "C"), ("SI504", "SI203", "C"), ("PAI203", "PAI104", "C")]

# Dosen pengampu default per kode MK (1 Ahmad, 2 Siti, 3 Fadli, 4 Zainal, 5 Nurul)
def dosen_untuk(kode):
    if kode.startswith("PAI"):
        return 5 if int(kode[3:]) % 2 == 0 else 4
    if kode in {"SI105", "SI205", "SI306", "SI307", "SI507"}:
        return 4
    n = int(kode[2:])
    return [1, 2, 3][n % 3]

# tahun akademik: id, kode, tahun, periode
TA = [(1, "20241", "2024/2025", "Ganjil"), (2, "20242", "2024/2025", "Genap"), (3, "20251", "2025/2026", "Ganjil"),
      (4, "20252", "2025/2026", "Genap"), (5, "20261", "2026/2027", "Ganjil")]
TA_ID = {t[1]: t[0] for t in TA}

kelas = []  # (id, ta_id, mk_kode, nama, dosen, kuota, dipublikasi)
kelas_idx = {}


def tambah_kelas(ta_kode, mk, nama="A", kuota=40, dosen=None):
    key = (ta_kode, mk, nama)
    if key in kelas_idx:
        return kelas_idx[key]
    kid = len(kelas) + 1
    kelas.append([kid, TA_ID[ta_kode], mk, nama, dosen or dosen_untuk(mk), kuota, 1])
    kelas_idx[key] = kid
    return kid


# Riwayat studi: mahasiswa_id → {ta_kode: (semester_ke, [kode MK], status KRS)}
NILAI = {
    # Hasan (SI 2024, kini semester 5)
    1: {
        "20241": [88, 91, 79, 84, 90, 76, 86],
        "20242": [82, 86, 74, 78, 92, 80, 85],
        "20251": [87, 76, 81, 89, 83, 88, 72],
        "20252": [84, 90, 77, 86, 88, 73],
    },
    # Nabila (SI 2025, kini semester 3)
    2: {"20251": [72, 68, 61, 80, 85, 74, 78], "20252": [66, 70, 58, 63, 82, 71, 76]},
    # Rizki (PAI 2025, kini semester 3)
    3: {"20251": [90, 88, 85, 82, 87, 91], "20252": [86, 84, 79, 88, 90]},
}
PRODI_MK = {1: "SI", 2: "PAI"}
MHS_PRODI = {1: 1, 2: 1, 3: 2, 4: 1}
MHS_ANGKATAN_TA = {1: "20241", 2: "20251", 3: "20251", 4: "20261"}


def mk_semester(prodi, semester):
    pref = PRODI_MK[prodi]
    return [m[1] for m in MK if m[1].startswith(pref) and m[4] == semester and not (pref == "SI" and m[1].startswith("PAI"))]


krs = []  # (id, mhs, ta_id, semester_ke, status, maks_sks, ips_acuan, diajukan_at, diproses_at, diproses_oleh)
krs_detail = []  # (id, krs_id, kelas_id)
nilai = []  # (krs_detail_id, angka, huruf, bobot, status, sumber)
ta_urut = [t[1] for t in TA]

for mhs, riwayat in NILAI.items():
    prodi = MHS_PRODI[mhs]
    mulai = ta_urut.index(MHS_ANGKATAN_TA[mhs])
    for ta_kode, angka_list in riwayat.items():
        sem = ta_urut.index(ta_kode) - mulai + 1
        kodes = mk_semester(prodi, sem)
        assert len(kodes) == len(angka_list), (mhs, ta_kode, kodes)
        kid = len(krs) + 1
        tanggal = {"20241": "2024-08-20", "20242": "2025-02-10", "20251": "2025-08-20", "20252": "2026-02-10"}[ta_kode]
        krs.append((kid, mhs, TA_ID[ta_kode], sem, "disetujui", 24, None, f"{tanggal} 09:00:00", f"{tanggal} 15:00:00", 2))
        for kode, angka in zip(kodes, angka_list):
            kelas_id = tambah_kelas(ta_kode, kode)
            did = len(krs_detail) + 1
            krs_detail.append((did, kid, kelas_id))
            huruf, bobot = konversi(angka)
            nilai.append((did, angka, huruf, bobot, "dipublikasi", "migrasi"))

# Semester aktif 20261: kelas & jadwal
JADWAL = []  # (kelas_id, hari, mulai, selesai, ruang_id)
RUANG = [(1, "R101", "Ruang 101", 40), (2, "R105", "Ruang 105", 40), (3, "R106", "Ruang 106", 40), (4, "R201", "Ruang 201", 45),
         (5, "R301", "Ruang 301", 40), (6, "R305", "Ruang 305", 40), (7, "R402", "Ruang 402", 50),
         (8, "LAB1", "Lab Komputer 1", 30), (9, "LAB2", "Lab Komputer 2", 30), (10, "MSJ", "Masjid Kampus", 200)]


def jadwal(mk, hari, mulai, selesai, ruang, nama="A", kuota=40, dosen=None):
    kid = tambah_kelas("20261", mk, nama, kuota, dosen)
    JADWAL.append((kid, hari, mulai, selesai, ruang))
    return kid

# SI semester 5 (Hasan). Dr. Ahmad Rahman (dosen 1) mengampu SI502, SI505, SI506.
for args in [("SI501", 2, "08:00", "10:30", 9, "A", 40, 3), ("SI502", 2, "13:00", "15:30", 7, "A", 40, 1),
             ("SI503", 3, "10:30", "13:00", 6, "A", 40, 2), ("SI504", 4, "13:00", "15:30", 8, "A", 40, 3),
             ("SI505", 4, "08:00", "09:40", 4, "A", 40, 1), ("SI506", 5, "08:00", "09:40", 7, "A", 40, 1),
             ("SI507", 6, "08:00", "09:40", 2, "A", 40, 4)]:
    jadwal(*args)
# SI semester 3 (Nabila memilih sendiri). SI307 kelas A bentrok dengan SI306 → pilih kelas B.
for args in [("SI301", 1, "08:00", "10:30", 8), ("SI302", 1, "13:00", "15:30", 5), ("SI303", 2, "08:00", "10:30", 5),
             ("SI304", 3, "08:00", "10:30", 9), ("SI305", 3, "13:00", "15:30", 8), ("SI306", 4, "10:00", "11:40", 2)]:
    jadwal(*args)
jadwal("SI307", 4, "10:30", "12:10", 3, "A", 40, 5)
jadwal("SI307", 5, "13:00", "14:40", 3, "B", 40, 4)
# SI semester 1 (paket mahasiswa baru)
for args in [("SI101", 1, "08:00", "10:30", 1), ("SI102", 2, "13:00", "15:30", 8), ("SI103", 3, "08:00", "10:30", 1),
             ("SI104", 4, "13:00", "14:40", 1), ("SI105", 5, "08:00", "09:40", 10), ("SI106", 5, "10:00", "11:40", 1),
             ("SI107", 6, "10:00", "11:40", 4)]:
    jadwal(*args)
# PAI semester 3 (Rizki)
for args in [("PAI301", 1, "08:00", "10:30", 2), ("PAI302", 1, "13:00", "15:30", 2), ("PAI303", 2, "08:00", "10:30", 3),
             ("PAI304", 3, "08:00", "09:40", 3), ("PAI305", 3, "10:00", "12:30", 2), ("PAI306", 4, "08:00", "10:30", 3)]:
    jadwal(*args)

# KRS semester aktif: Hasan disetujui, Rizki menunggu persetujuan PA.
def krs_aktif(mhs, sem, status, kodes, ips):
    kid = len(krs) + 1
    maks = 24 if ips is None or ips >= 3 else 21
    krs.append((kid, mhs, 5, sem, status, maks, ips, "2026-11-20 09:00:00",
                "2026-11-21 10:00:00" if status == "disetujui" else None, 2 if status == "disetujui" else None))
    for kode in kodes:
        did = len(krs_detail) + 1
        krs_detail.append((did, kid, kelas_idx[("20261", kode, "A")]))

def ips(mhs, ta_kode):
    kodes = mk_semester(MHS_PRODI[mhs], ta_urut.index(ta_kode) - ta_urut.index(MHS_ANGKATAN_TA[mhs]) + 1)
    mutu = sks = 0
    for kode, angka in zip(kodes, NILAI[mhs][ta_kode]):
        mutu += konversi(angka)[1] * MK_BY[kode][3]
        sks += MK_BY[kode][3]
    return round(mutu / sks, 2)

krs_aktif(1, 5, "disetujui", ["SI501", "SI502", "SI503", "SI504", "SI505", "SI506", "SI507"], ips(1, "20252"))
krs_aktif(3, 3, "diajukan", ["PAI301", "PAI302", "PAI303", "PAI304", "PAI305", "PAI306"], ips(3, "20252"))

# Jumlah kursi terisi per kelas (KRS diajukan/disetujui)
terisi = {}
for _did, krs_id, kelas_id in krs_detail:
    terisi[kelas_id] = terisi.get(kelas_id, 0) + 1

# IPK & SKS lulus (nilai terbaik per MK)
def indeks(mhs):
    mutu = sks = lulus = 0
    for ta_kode, angka_list in NILAI[mhs].items():
        sem = ta_urut.index(ta_kode) - ta_urut.index(MHS_ANGKATAN_TA[mhs]) + 1
        for kode, angka in zip(mk_semester(MHS_PRODI[mhs], sem), angka_list):
            huruf, bobot = konversi(angka)
            s = MK_BY[kode][3]
            mutu += bobot * s
            sks += s
            lulus += s if huruf in LULUS else 0
    return round(mutu / sks, 2), lulus


def q(v):
    if v is None:
        return "NULL"
    if isinstance(v, (int, float)):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


def insert(tabel, kolom, rows):
    isi = ",\n".join("  (" + ", ".join(q(v) for v in r) + ")" for r in rows)
    return f"INSERT INTO {tabel} ({', '.join(kolom)}) VALUES\n{isi};\n\n"


sql = ["-- =====================================================================\n",
       "-- SIDIK — Data DEMO SIAKAD (dibuat oleh scripts/gen-demo-akademik.py, jangan diedit manual)\n",
       "-- Dijalankan setelah data-demo.sql: npm run db:demo\n",
       "-- =====================================================================\n\n",
       "SET time_zone = '+07:00';\n\n"]
sql.append(insert("ruang", ["id", "kode", "nama", "kapasitas"], RUANG))
sql.append(insert("kurikulum", ["id", "prodi_id", "kode", "nama", "angkatan_mulai"],
                  [(1, 1, "SI-2024", "Kurikulum Sistem Informasi 2024", 2024), (2, 2, "PAI-2024", "Kurikulum PAI 2024", 2024)]))
sql.append(insert("mata_kuliah", ["id", "kurikulum_id", "kode", "nama", "sks", "semester", "jenis"],
                  [(MK_ID[m[1]],) + m for m in MK]))
sql.append(insert("prasyarat_mk", ["mk_id", "prasyarat_mk_id", "nilai_min"],
                  [(MK_ID[a], MK_ID[b], c) for a, b, c in PRASYARAT]))
sql.append("""-- Semester aktif 2026/2027 Ganjil. Periode KRS, tambah/batal, dan input nilai sengaja dibuka lebar
-- agar semua alur dapat dicoba; sesuaikan tanggalnya di menu Tahun & Kalender Akademik.
INSERT INTO tahun_akademik (id, kode, tahun, periode, aktif, krs_mulai, krs_selesai, perubahan_mulai, perubahan_selesai,
  kuliah_mulai, kuliah_selesai, uts_mulai, uts_selesai, uas_mulai, uas_selesai, nilai_mulai, nilai_selesai) VALUES
  (1, '20241', '2024/2025', 'Ganjil', 0, '2024-08-01', '2024-08-31', '2024-09-02', '2024-09-13', '2024-09-02', '2024-12-20', '2024-10-21', '2024-10-31', '2024-12-09', '2024-12-20', '2024-12-09', '2025-01-10'),
  (2, '20242', '2024/2025', 'Genap',  0, '2025-01-20', '2025-02-14', '2025-02-17', '2025-02-28', '2025-02-17', '2025-06-13', '2025-04-14', '2025-04-25', '2025-06-02', '2025-06-13', '2025-06-02', '2025-07-04'),
  (3, '20251', '2025/2026', 'Ganjil', 0, '2025-08-01', '2025-08-29', '2025-09-01', '2025-09-12', '2025-09-01', '2025-12-19', '2025-10-20', '2025-10-31', '2025-12-08', '2025-12-19', '2025-12-08', '2026-01-09'),
  (4, '20252', '2025/2026', 'Genap',  0, '2026-01-19', '2026-02-13', '2026-02-16', '2026-02-27', '2026-02-16', '2026-06-12', '2026-04-13', '2026-04-24', '2026-06-01', '2026-06-12', '2026-06-01', '2026-07-03'),
  (5, '20261', '2026/2027', 'Ganjil', 1, '2026-08-01', '2026-12-31', '2026-09-01', '2026-12-31', '2026-09-01', '2026-12-18', '2026-10-12', '2026-10-24', '2026-12-07', '2026-12-18', '2026-11-01', '2027-01-15');

INSERT INTO agenda_akademik (tahun_akademik_id, judul, mulai, selesai, jenis) VALUES
  (5, 'Masa Orientasi Mahasiswa Baru', '2026-08-24', '2026-08-28', 'kegiatan'),
  (5, 'Libur Maulid Nabi Muhammad SAW', '2026-08-26', '2026-08-26', 'libur'),
  (5, 'Dies Natalis IAI Sukabumi', '2026-11-10', '2026-11-10', 'kegiatan'),
  (5, 'Libur Akhir Semester Ganjil', '2026-12-21', '2027-01-31', 'libur'),
  (5, 'Wisuda Periode I', '2027-01-23', '2027-01-23', 'kegiatan');

""")
sql.append(insert("kelas", ["id", "tahun_akademik_id", "mk_id", "nama", "dosen_id", "kuota", "terisi", "dipublikasi"],
                  [(k[0], k[1], MK_ID[k[2]], k[3], k[4], k[5], terisi.get(k[0], 0), k[6]) for k in kelas]))
sql.append(insert("jadwal_kelas", ["kelas_id", "hari", "jam_mulai", "jam_selesai", "ruang_id"], JADWAL))
sql.append(insert("krs", ["id", "mahasiswa_id", "tahun_akademik_id", "semester_ke", "status", "maks_sks", "ips_acuan",
                          "diajukan_at", "diproses_at", "diproses_oleh"], krs))
sql.append(insert("krs_detail", ["id", "krs_id", "kelas_id"], krs_detail))
sql.append(insert("nilai", ["krs_detail_id", "nilai_angka", "nilai_huruf", "bobot", "status", "sumber"], nilai))
sql.append("-- Cache IPK & SKS lulus (dihitung dari nilai di atas)\n")
for mhs in NILAI:
    ipk, lulus = indeks(mhs)
    sql.append(f"UPDATE mahasiswa SET ipk = {ipk}, total_sks = {lulus} WHERE id = {mhs};\n")
sql.append("UPDATE mahasiswa SET ipk = NULL, total_sks = 0 WHERE id = 4;\n")
OUT.write_text("".join(sql), encoding="utf-8")
print(f"✓ {OUT.name}: {len(MK)} MK, {len(kelas)} kelas, {len(krs)} KRS, {len(nilai)} nilai")
for mhs in NILAI:
    print("  mahasiswa", mhs, "IPK/SKS", indeks(mhs))

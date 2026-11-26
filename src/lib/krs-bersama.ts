// Fungsi KRS murni yang dipakai di server maupun klien (validasi real-time saat memilih kelas).

export type SlotKelas = { kode: string; kelas: string; jadwal: { hari: number; mulai: string; selesai: string }[] };

/** Daftar pasangan kelas yang jadwalnya tumpang tindih. */
export function cariBentrok(dipilih: SlotKelas[]) {
  const bentrok: string[] = [];
  dipilih.forEach((a, i) =>
    dipilih.slice(i + 1).forEach((b) => {
      const tabrak = a.jadwal.some((x) => b.jadwal.some((y) => x.hari === y.hari && x.mulai < y.selesai && y.mulai < x.selesai));
      if (tabrak) bentrok.push(`${a.kode} (${a.kelas}) bentrok dengan ${b.kode} (${b.kelas})`);
    }),
  );
  return bentrok;
}

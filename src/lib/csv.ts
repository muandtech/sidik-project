// Ekspor tabel ke CSV yang langsung terbuka rapi di Excel (BOM UTF-8, pemisah titik koma untuk lokal Indonesia).

export function keCsv(header: string[], baris: (string | number | null | undefined)[][]) {
  const sel = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? "" : String(v);
    // Cegah formula injection di Excel.
    const aman = /^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
    return /[";\n]/.test(aman) ? `"${aman.replace(/"/g, '""')}"` : aman;
  };
  return `﻿${[header, ...baris].map((r) => r.map(sel).join(";")).join("\r\n")}`;
}

export function responsCsv(namaBerkas: string, isi: string) {
  return new Response(isi, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${namaBerkas.replace(/[^\w.-]/g, "_")}"`,
      "Cache-Control": "no-store",
    },
  });
}

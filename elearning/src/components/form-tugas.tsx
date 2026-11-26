import { simpanTugas } from "@/app/actions/tugas";
import { AksiForm, Field, inputClass } from "@/components/form";

type Tugas = { id: number; judul: string; deskripsi: string; tenggat: string; terima_terlambat: number; tipe_berkas: string; maks_mb: number; bobot: number; pertemuan_id: number | null };

export function FormTugas({ courseId, pertemuan, tugas }: { courseId: number; pertemuan: { id: number; ke: number }[]; tugas?: Tugas }) {
  const id = tugas?.id ?? "baru";
  return (
    <AksiForm action={simpanTugas} tombol={tugas ? "Simpan Perubahan" : "Buat Tugas"} resetSukses={!tugas}>
      <input type="hidden" name="course_id" value={courseId} />
      {tugas && <input type="hidden" name="id" value={tugas.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Judul" htmlFor={`tg-j-${id}`} className="sm:col-span-2"><input id={`tg-j-${id}`} name="judul" required maxLength={160} defaultValue={tugas?.judul} className={inputClass} /></Field>
        <Field label="Deskripsi & instruksi" htmlFor={`tg-d-${id}`} className="sm:col-span-2"><textarea id={`tg-d-${id}`} name="deskripsi" required rows={4} defaultValue={tugas?.deskripsi} className={inputClass} /></Field>
        <Field label="Tenggat" htmlFor={`tg-t-${id}`}><input id={`tg-t-${id}`} type="datetime-local" name="tenggat" required defaultValue={tugas?.tenggat.slice(0, 16).replace(" ", "T")} className={inputClass} /></Field>
        <Field label="Pertemuan (opsional)" htmlFor={`tg-p-${id}`}>
          <select id={`tg-p-${id}`} name="pertemuan_id" defaultValue={tugas?.pertemuan_id ?? ""} className={inputClass}>
            <option value="">—</option>
            {pertemuan.map((p) => <option key={p.id} value={p.id}>Pertemuan {p.ke}</option>)}
          </select>
        </Field>
        <Field label="Tipe berkas (ekstensi)" htmlFor={`tg-x-${id}`}><input id={`tg-x-${id}`} name="tipe_berkas" defaultValue={tugas?.tipe_berkas ?? "pdf,doc,docx"} className={inputClass} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Maks MB" htmlFor={`tg-m-${id}`}><input id={`tg-m-${id}`} type="number" name="maks_mb" min={1} max={100} defaultValue={tugas?.maks_mb ?? 10} className={inputClass} /></Field>
          <Field label="Bobot" htmlFor={`tg-b-${id}`}><input id={`tg-b-${id}`} type="number" name="bobot" min={1} max={10} defaultValue={tugas?.bobot ?? 1} className={inputClass} /></Field>
        </div>
        <Field label="Lampiran soal (opsional)" htmlFor={`tg-l-${id}`}><input id={`tg-l-${id}`} type="file" name="lampiran" className="text-sm" /></Field>
        <label className="flex items-center gap-2 self-end text-sm">
          <input type="checkbox" name="terima_terlambat" value="1" defaultChecked={tugas ? Boolean(tugas.terima_terlambat) : true} className="size-4 accent-campus" />
          Terima pengumpulan terlambat (ditandai)
        </label>
      </div>
    </AksiForm>
  );
}

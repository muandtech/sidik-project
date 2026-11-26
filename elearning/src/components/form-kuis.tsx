import { simpanKuis } from "@/app/actions/kuis";
import { AksiForm, Field, inputClass } from "@/components/form";

type Kuis = { id: number; judul: string; jenis: string; buka_at: string; tutup_at: string; durasi_menit: number; acak: number; maks_percobaan: number; syarat_presensi: number };
const dt = (v?: string) => (v ? v.slice(0, 16).replace(" ", "T") : "");

export function FormKuis({ courseId, kuis }: { courseId: number; kuis?: Kuis }) {
  const id = kuis?.id ?? "baru";
  return (
    <AksiForm action={simpanKuis} tombol={kuis ? "Simpan Pengaturan" : "Buat Kuis"} resetSukses={!kuis}>
      <input type="hidden" name="course_id" value={courseId} />
      {kuis && <input type="hidden" name="id" value={kuis.id} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Judul" htmlFor={`k-j-${id}`} className="sm:col-span-2"><input id={`k-j-${id}`} name="judul" required maxLength={160} defaultValue={kuis?.judul} className={inputClass} /></Field>
        <Field label="Jenis" htmlFor={`k-n-${id}`}>
          <select id={`k-n-${id}`} name="jenis" defaultValue={kuis?.jenis ?? "kuis"} className={inputClass}><option value="kuis">Kuis</option><option value="uts">UTS</option><option value="uas">UAS</option></select>
        </Field>
        <Field label="Durasi (menit)" htmlFor={`k-d-${id}`}><input id={`k-d-${id}`} type="number" name="durasi_menit" min={1} max={600} required defaultValue={kuis?.durasi_menit ?? 30} className={inputClass} /></Field>
        <Field label="Dibuka" htmlFor={`k-b-${id}`}><input id={`k-b-${id}`} type="datetime-local" name="buka_at" required defaultValue={dt(kuis?.buka_at)} className={inputClass} /></Field>
        <Field label="Ditutup" htmlFor={`k-t-${id}`}><input id={`k-t-${id}`} type="datetime-local" name="tutup_at" required defaultValue={dt(kuis?.tutup_at)} className={inputClass} /></Field>
        <Field label="Maks. percobaan" htmlFor={`k-p-${id}`}><input id={`k-p-${id}`} type="number" name="maks_percobaan" min={1} max={10} defaultValue={kuis?.maks_percobaan ?? 1} className={inputClass} /></Field>
        <div className="flex flex-col justify-end gap-1.5 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" name="acak" value="1" defaultChecked={kuis ? Boolean(kuis.acak) : true} className="size-4 accent-campus" /> Acak urutan soal</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="syarat_presensi" value="1" defaultChecked={Boolean(kuis?.syarat_presensi)} className="size-4 accent-campus" /> Wajib presensi minimal</label>
        </div>
      </div>
    </AksiForm>
  );
}

import type { Metadata } from "next";
import { ImporForm } from "@/components/staf/impor-form";
import { MasterSeksi } from "@/components/staf/master-crud";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { punyaIzin, requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Dosen" };

export default async function DosenPage({ searchParams }: PageProps<"/staf/master/dosen">) {
  const user = await requireIzin("master", "R");
  return (
    <>
      <PageHeader boxed title="Data Dosen" description="Dosen baru otomatis mendapat akun login (username = NIDN, password awal = NIDN)." />
      {(await punyaIzin(user, "master", "C")) && (
        <Card className="mb-5">
          <CardHeader title="Impor Dosen dari Excel/CSV" />
          <div className="p-4 pt-2 sm:p-5 sm:pt-2">
            <ImporForm jenis="dosen" kolom="nidn, nama, email, prodi (kode), jabatan, no_hp" />
          </div>
        </Card>
      )}
      <MasterSeksi jenis="dosen" user={user} params={await searchParams} />
    </>
  );
}

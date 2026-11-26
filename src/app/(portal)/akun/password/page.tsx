import type { Metadata } from "next";
import { GantiPasswordForm } from "@/components/auth/password-forms";
import { Card, PageHeader } from "@/components/ui";
import { getPengaturan } from "@/lib/konfigurasi";

export const metadata: Metadata = { title: "Ganti Password" };

// FR-POR-10: ganti password dengan validasi password lama dan kebijakan kekuatan password.
export default async function GantiPasswordPage() {
  const min = Number((await getPengaturan()).password_min_panjang) || 8;
  return (
    <>
      <PageHeader boxed title="Ganti Password" description="Setelah diganti, session di perangkat lain otomatis diakhiri." />
      <Card className="p-4 sm:p-5">
        <GantiPasswordForm minPanjang={min} />
      </Card>
    </>
  );
}

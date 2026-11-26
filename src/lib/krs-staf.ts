import "server-only";
import type { SessionUser } from "@/lib/session";

/** Lingkup KRS yang boleh dilihat: Dosen PA → bimbingan, Kaprodi → prodinya, selain itu semua. */
export function lingkupKrs(user: SessionUser): { sql: string; params: unknown[] } {
  if (user.role === "dosen") return { sql: "m.dosen_pa_id = ?", params: [user.dosenId ?? 0] };
  if (user.role === "kaprodi") return { sql: "p.kaprodi_id = ?", params: [user.dosenId ?? 0] };
  return { sql: "1 = 1", params: [] };
}

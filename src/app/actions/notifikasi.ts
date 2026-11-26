"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/session";

/** Menandai satu notifikasi dibaca lalu membuka tautannya (hanya tautan internal). */
export async function bukaNotifikasi(formData: FormData) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const id = Number(formData.get("id"));
  await db.execute("UPDATE notifikasi SET dibaca_at = COALESCE(dibaca_at, NOW()) WHERE id = ? AND user_id = ?", [id, user.userId]);
  const tautan = String(formData.get("tautan") ?? "");
  if (tautan.startsWith("/") && !tautan.startsWith("//")) redirect(tautan);
  refresh();
}

export async function tandaiSemuaDibaca() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  await db.execute("UPDATE notifikasi SET dibaca_at = NOW() WHERE user_id = ? AND dibaca_at IS NULL", [user.userId]);
  refresh();
}

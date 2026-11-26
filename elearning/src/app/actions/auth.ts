"use server";

import { redirect } from "next/navigation";
import { getUser, hapusSession } from "@/lib/session";
import { catatAudit } from "@/lib/audit";
import { urlLogoutSidik } from "@/lib/sidik";

/** Logout E-Learning juga mengakhiri session SIDIK dan client lain (single logout, FR-SSO-04). */
export async function keluar() {
  const user = await getUser();
  await hapusSession();
  if (user) await catatAudit(user.id, "logout", "single logout");
  redirect(urlLogoutSidik());
}

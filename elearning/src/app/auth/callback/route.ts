import { NextResponse, type NextRequest } from "next/server";
import { catatAudit } from "@/lib/audit";
import { db, queryOne } from "@/lib/db";
import { petakanRole, buatSession } from "@/lib/session";
import { tukarKode, verifikasiJwt } from "@/lib/sidik";

function gagal(pesan: string) {
  return new Response(`Login SSO gagal: ${pesan}. Coba lagi dari menu E-Learning di SIDIK.`, { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

/** Callback OIDC: tukar code (PKCE), verifikasi ID token RS256 + nonce, salin identitas minimum, buat session. */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  if (p.get("error")) return gagal(p.get("error_description") ?? p.get("error")!);
  const st = await queryOne<{ code_verifier: string; nonce: string; next: string | null }>(
    "SELECT code_verifier, nonce, next FROM oidc_state WHERE state = ? AND expires_at > NOW()",
    [p.get("state") ?? ""],
  );
  if (!st) return gagal("state tidak valid atau kedaluwarsa");
  await db.execute("DELETE FROM oidc_state WHERE state = ?", [p.get("state")]);
  try {
    const token = await tukarKode(p.get("code") ?? "", st.code_verifier);
    const k = await verifikasiJwt(token.id_token, { nonce: st.nonce });
    const roles = (k.roles as string[] | undefined) ?? [String(k.role)];
    const role = petakanRole(String(k.role), roles);
    if (!role) return gagal("akun ini tidak memiliki akses E-Learning (hanya mahasiswa, dosen, Kaprodi, pimpinan, dan admin)");
    await db.execute(
      `INSERT INTO users (sidik_user_id, username, nama, email, role, prodi, last_login) VALUES (?, ?, ?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE username = VALUES(username), nama = VALUES(nama), email = VALUES(email), role = VALUES(role),
         prodi = VALUES(prodi), status = 'aktif', last_login = NOW()`,
      [Number(k.sub), String(k.nomor_induk ?? k.preferred_username), String(k.name), String(k.email), role, (k.prodi as string | null) ?? null],
    );
    const u = await queryOne<{ id: number }>("SELECT id FROM users WHERE sidik_user_id = ?", [Number(k.sub)]);
    await buatSession(u!.id, k.sid ? String(k.sid) : null, token.access_token);
    await catatAudit(u!.id, "login", `SSO SIDIK sebagai ${role}`);
    return NextResponse.redirect(new URL(st.next ?? "/", req.nextUrl.origin));
  } catch (e) {
    return gagal(e instanceof Error ? e.message : "kesalahan tidak dikenal");
  }
}

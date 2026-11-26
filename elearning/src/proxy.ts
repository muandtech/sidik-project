import { NextResponse, type NextRequest } from "next/server";

// Tanpa cookie session langsung ke /login (yang meneruskan ke SSO SIDIK). Validasi sebenarnya di layout.
export function proxy(request: NextRequest) {
  if (!request.cookies.has("el_session")) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/kelas/:path*", "/bank-soal/:path*", "/monitoring/:path*", "/admin/:path*", "/notifikasi/:path*"],
};

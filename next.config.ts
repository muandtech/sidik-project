import type { NextConfig } from "next";

// Header keamanan dasar (NFR-04). HSTS hanya di production (HTTPS).
const headerKeamanan = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
];

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: headerKeamanan }];
  },
  experimental: {
    // forbidden() → halaman 403 untuk akses tanpa izin RBAC (SD-S2-01).
    authInterrupts: true,
    serverActions: {
      // Unggah bukti transfer (pengaturan konfirmasi_maks_berkas_mb, default 2 MB) + overhead multipart.
      bodySizeLimit: "3mb",
    },
  },
};

export default nextConfig;

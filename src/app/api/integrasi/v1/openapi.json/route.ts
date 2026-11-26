import { ISSUER } from "@/lib/oidc";

// Kontrak Integration API SIDIK ↔ E-Learning (EL-S2-04, PRD Bab D). Versi dibekukan sebelum Sprint 3.
export function GET() {
  const iss = ISSUER();
  const bearer = [{ service: [] }];
  const galat = { description: "Galat", content: { "application/json": { schema: { $ref: "#/components/schemas/Galat" } } } };
  return Response.json({
    openapi: "3.1.0",
    info: {
      title: "SIDIK Integration API",
      version: "1.0.0",
      description:
        "Data kelas & peserta (SIDIK → E-Learning) dan nilai akhir (E-Learning → SIDIK). Autentikasi: OAuth2 client_credentials. " +
        "Webhook keluar: event kelas.dipublikasi, krs.disetujui, krs.diubah, nilai.dipublikasi, user.dinonaktifkan; " +
        "header X-SIDIK-Signature = 'sha256=' + HMAC-SHA256(body, SHA-256 hex dari client secret). Data keuangan tidak pernah dikirim (BR-SD-12).",
    },
    servers: [{ url: `${iss}/api/integrasi/v1` }],
    components: {
      securitySchemes: {
        service: { type: "oauth2", flows: { clientCredentials: { tokenUrl: `${iss}/oauth/token`, scopes: { "kelas:read": "Baca kelas", "peserta:read": "Baca peserta", "nilai:write": "Kirim nilai", "presensi:write": "Kirim presensi" } } } },
      },
      schemas: {
        Galat: { type: "object", properties: { error: { type: "string" }, message: { type: "string" } } },
        Jadwal: { type: "object", properties: { hari: { type: "integer", description: "1=Senin … 7=Minggu" }, jam_mulai: { type: "string" }, jam_selesai: { type: "string" }, ruang: { type: ["string", "null"] } } },
        Kelas: {
          type: "object",
          properties: {
            id: { type: "integer" }, kode_kelas: { type: "string" }, nama_kelas: { type: "string" }, kode_mk: { type: "string" }, nama_mk: { type: "string" },
            sks: { type: "integer" }, semester: { type: "integer" }, prodi: { type: "string" }, dosen_id: { type: ["integer", "null"] },
            dosen_user_id: { type: ["integer", "null"], description: "sub pada ID token SSO" }, dosen_nidn: { type: ["string", "null"] }, dosen_nama: { type: ["string", "null"] },
            kuota: { type: "integer" }, jumlah_peserta: { type: "integer" }, updated_at: { type: "string", format: "date-time" },
            jadwal: { type: "array", items: { $ref: "#/components/schemas/Jadwal" } },
          },
        },
        Peserta: { type: "object", properties: { user_id: { type: "integer", description: "sub pada ID token SSO" }, nim: { type: "string" }, nama: { type: "string" }, email: { type: "string" }, prodi: { type: "string" }, angkatan: { type: "integer" } } },
        BatchNilai: {
          type: "object",
          required: ["kelas_id", "nilai"],
          properties: { kelas_id: { type: "integer" }, nilai: { type: "array", maxItems: 1000, items: { type: "object", required: ["nim", "nilai_angka"], properties: { nim: { type: "string" }, nilai_angka: { type: "number", minimum: 0, maximum: 100 } } } } },
        },
        HasilBatch: {
          type: "object",
          properties: {
            status: { enum: ["diterima", "ditolak"] }, kelas_id: { type: "integer" }, diterima: { type: "integer" }, status_nilai: { type: ["string", "null"] },
            errors: { type: "array", items: { type: "object", properties: { nim: { type: "string" }, alasan: { type: "string" } } } },
          },
        },
      },
    },
    security: bearer,
    paths: {
      "/kelas": {
        get: {
          summary: "Daftar kelas terpublikasi (FR-API-01)",
          parameters: [
            { name: "tahun_akademik", in: "query", schema: { type: "string", example: "20261" }, description: "Default semester aktif" },
            { name: "updated_since", in: "query", schema: { type: "string", format: "date-time" }, description: "Sinkron inkremental" },
          ],
          responses: { 200: { description: "OK", content: { "application/json": { schema: { type: "object", properties: { tahun_akademik: { type: "string" }, data: { type: "array", items: { $ref: "#/components/schemas/Kelas" } } } } } } }, 401: galat, 403: galat },
        },
      },
      "/kelas/{id}/peserta": {
        get: {
          summary: "Peserta kelas dari KRS disetujui (FR-API-02)",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
          responses: { 200: { description: "OK", content: { "application/json": { schema: { type: "object", properties: { kelas_id: { type: "integer" }, data: { type: "array", items: { $ref: "#/components/schemas/Peserta" } } } } } } }, 404: galat },
        },
      },
      "/nilai": {
        post: {
          summary: "Kirim batch nilai akhir (FR-API-03)",
          parameters: [{ name: "Idempotency-Key", in: "header", required: true, schema: { type: "string", minLength: 8, maxLength: 100 } }],
          requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/BatchNilai" } } } },
          responses: { 200: { description: "Diterima (status nilai: menunggu validasi)", content: { "application/json": { schema: { $ref: "#/components/schemas/HasilBatch" } } } }, 422: { description: "Ditolak; lihat errors per mahasiswa", content: { "application/json": { schema: { $ref: "#/components/schemas/HasilBatch" } } } } },
        },
      },
      "/nilai/status": {
        get: { summary: "Status validasi/publikasi nilai per mahasiswa", parameters: [{ name: "kelas_id", in: "query", required: true, schema: { type: "integer" } }], responses: { 200: { description: "OK" } } },
      },
      "/presensi": {
        post: { summary: "Rekap presensi per mahasiswa (opsional)", requestBody: { content: { "application/json": { schema: { type: "object", properties: { kelas_id: { type: "integer" }, rekap: { type: "array", items: { type: "object", properties: { nim: { type: "string" }, hadir: { type: "integer" }, total: { type: "integer" } } } } } } } } }, responses: { 200: { description: "OK" } } },
      },
    },
  });
}

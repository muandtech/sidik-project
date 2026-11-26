import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// Adaptor payment gateway (FR-KEU-05/06). Penyedia dipilih lewat env PAYMENT_PROVIDER:
//   simulator — sandbox lokal tanpa akun merchant (default di development)
//   midtrans  — Midtrans Core API (VA BCA/BNI/BRI/Permata & QRIS); sandbox/production lewat MIDTRANS_IS_PRODUCTION

export const BANK = { bca: "BCA", bni: "BNI", bri: "BRI", permata: "Permata" } as const;
export type Bank = keyof typeof BANK;

export type Permintaan = { orderId: string; jumlah: number; metode: "va" | "qris"; bank?: Bank; nama: string; email: string; berlakuMenit: number };
export type Hasil = { nomorVa?: string; qrisString?: string; refGateway: string };

/** Hasil verifikasi callback yang sudah dinormalisasi. */
export type Callback = { valid: boolean; orderId: string | null; ref: string | null; status: "lunas" | "kedaluwarsa" | "batal" | "menunggu" | "lainnya"; jumlah: number | null };

export interface Gateway {
  nama: string;
  sandbox: boolean;
  buat(p: Permintaan): Promise<Hasil>;
  verifikasi(body: string, headers: Headers): Callback;
  /** Cek status langsung ke gateway (rekonsiliasi bila callback tidak diterima). */
  cekStatus?(orderId: string): Promise<Callback>;
}

function samaAman(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Sandbox lokal: nomor VA/QRIS dibuat deterministik; callback ditandatangani HMAC-SHA256 dengan PAYMENT_CALLBACK_SECRET. */
const simulator: Gateway = {
  nama: "simulator",
  sandbox: true,
  async buat(p) {
    const angka = BigInt(`0x${createHash("sha256").update(p.orderId).digest("hex").slice(0, 12)}`).toString().padStart(12, "0").slice(0, 12);
    const prefix = { bca: "39358", bni: "98812", bri: "26215", permata: "8528" }[p.bank ?? "bca"];
    return p.metode === "va"
      ? { nomorVa: `${prefix}${angka}`.slice(0, 16), refGateway: `SIM-${p.orderId}` }
      : { qrisString: `00020101021226590013ID.SIMULATOR0118${p.orderId}5204829953033605406${p.jumlah}5802ID5920IAI SUKABUMI SIM6008SUKABUMI6304ABCD`, refGateway: `SIM-${p.orderId}` };
  },
  verifikasi(body, headers) {
    const secret = process.env.PAYMENT_CALLBACK_SECRET ?? "";
    const sig = headers.get("x-callback-signature") ?? "";
    const benar = secret ? createHmac("sha256", secret).update(body).digest("hex") : "";
    let d: { order_id?: string; status?: string; amount?: number; ref?: string } = {};
    try {
      d = JSON.parse(body);
    } catch {}
    const status = d.status === "paid" ? "lunas" : d.status === "expired" ? "kedaluwarsa" : d.status === "cancel" ? "batal" : "lainnya";
    return { valid: Boolean(secret) && samaAman(sig, benar), orderId: d.order_id ?? null, ref: d.ref ?? null, status, jumlah: d.amount ?? null };
  },
};

const midtransBase = () => (process.env.MIDTRANS_IS_PRODUCTION === "true" ? "https://api.midtrans.com" : "https://api.sandbox.midtrans.com");

/** Midtrans Core API. Signature callback = SHA512(order_id + status_code + gross_amount + server_key). */
const midtrans: Gateway = {
  nama: "midtrans",
  sandbox: process.env.MIDTRANS_IS_PRODUCTION !== "true",
  async buat(p) {
    const key = process.env.MIDTRANS_SERVER_KEY;
    if (!key) throw new Error("MIDTRANS_SERVER_KEY belum diatur.");
    const body = {
      payment_type: p.metode === "va" ? (p.bank === "permata" ? "permata" : "bank_transfer") : "qris",
      transaction_details: { order_id: p.orderId, gross_amount: p.jumlah },
      customer_details: { first_name: p.nama.slice(0, 50), email: p.email },
      custom_expiry: { expiry_duration: p.berlakuMenit, unit: "minute" },
      ...(p.metode === "va" && p.bank !== "permata" ? { bank_transfer: { bank: p.bank } } : {}),
    };
    const res = await fetch(`${midtransBase()}/v2/charge`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const d = await res.json();
    if (!res.ok || !String(d.status_code).startsWith("2")) throw new Error(`Midtrans: ${d.status_message ?? res.status}`);
    const nomorVa = d.va_numbers?.[0]?.va_number ?? d.permata_va_number;
    const qris = d.actions?.find((a: { name: string }) => a.name === "generate-qr-code")?.url ?? d.qr_string;
    return { nomorVa, qrisString: qris, refGateway: d.transaction_id };
  },
  verifikasi(body) {
    let d: Record<string, string> = {};
    try {
      d = JSON.parse(body);
    } catch {}
    const key = process.env.MIDTRANS_SERVER_KEY ?? "";
    const benar = createHash("sha512").update(`${d.order_id}${d.status_code}${d.gross_amount}${key}`).digest("hex");
    const ts = d.transaction_status;
    const status =
      ts === "settlement" || (ts === "capture" && d.fraud_status === "accept")
        ? "lunas"
        : ts === "expire"
          ? "kedaluwarsa"
          : ts === "cancel" || ts === "deny"
            ? "batal"
            : ts === "pending"
              ? "menunggu"
              : "lainnya";
    return { valid: Boolean(key) && samaAman(d.signature_key ?? "", benar), orderId: d.order_id ?? null, ref: d.transaction_id ?? null, status, jumlah: d.gross_amount ? Math.round(Number(d.gross_amount)) : null };
  },
  async cekStatus(orderId) {
    const key = process.env.MIDTRANS_SERVER_KEY ?? "";
    const res = await fetch(`${midtransBase()}/v2/${encodeURIComponent(orderId)}/status`, {
      headers: { Accept: "application/json", Authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}` },
      signal: AbortSignal.timeout(10000),
    });
    // Respons status API ditandatangani sama dengan callback, jadi diverifikasi dengan cara yang sama.
    return this.verifikasi(await res.text(), res.headers);
  },
};

const GATEWAY: Record<string, Gateway> = { simulator, midtrans };

export function getGateway(nama = process.env.PAYMENT_PROVIDER ?? "simulator") {
  const g = GATEWAY[nama];
  if (!g) throw new Error(`PAYMENT_PROVIDER "${nama}" tidak dikenal.`);
  if (g.nama === "simulator" && process.env.NODE_ENV === "production" && process.env.PAYMENT_ALLOW_SIMULATOR !== "true") {
    throw new Error("Simulator pembayaran tidak boleh dipakai di production.");
  }
  return g;
}

/** Tanda tangan callback simulator (dipakai tombol "Simulasikan Bayar" di mode sandbox). */
export function tandaTanganSimulator(body: string) {
  return createHmac("sha256", process.env.PAYMENT_CALLBACK_SECRET ?? "").update(body).digest("hex");
}

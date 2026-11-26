import "server-only";
import nodemailer from "nodemailer";

// Pengiriman email lewat SMTP (env SMTP_*). Tanpa SMTP, isi email dicetak di terminal server (development).

let transport: nodemailer.Transporter | null | undefined;

function getTransport() {
  if (transport !== undefined) return transport;
  transport = process.env.SMTP_HOST
    ? nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT ?? 587),
        secure: Number(process.env.SMTP_PORT) === 465,
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
      })
    : null;
  return transport;
}

export function smtpAktif() {
  return Boolean(process.env.SMTP_HOST);
}

/** Mengirim email; mengembalikan false bila SMTP belum dikonfigurasi (email hanya dicetak di log). */
export async function kirimEmail(pesan: { ke: string; subjek: string; teks: string }) {
  const t = getTransport();
  if (!t) {
    console.info(`[email:dev] Ke: ${pesan.ke}\nSubjek: ${pesan.subjek}\n${pesan.teks}`);
    return false;
  }
  await t.sendMail({ from: process.env.SMTP_FROM, to: pesan.ke, subject: pesan.subjek, text: pesan.teks });
  return true;
}

export function urlAplikasi(path: string) {
  return `${(process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "")}${path}`;
}

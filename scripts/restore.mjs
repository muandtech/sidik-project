// Restore basis data SIDIK dari berkas backup (.sql.gz). MENIMPA seluruh tabel di database tujuan.
//   node --env-file-if-exists=.env.local scripts/restore.mjs backups/sidik_db-20261124-0200.sql.gz --ya
// Uji restore berkala ke database terpisah: DB_NAME=sidik_restore_test node ... (NFR-08).
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import mysql from "mysql2/promise";

const [berkas, konfirmasi] = process.argv.slice(2);
if (!berkas || konfirmasi !== "--ya") {
  console.error("Pemakaian: node scripts/restore.mjs <berkas.sql.gz> --ya   (seluruh tabel database tujuan akan ditimpa)");
  process.exit(1);
}
const database = process.env.DB_NAME ?? "sidik_db";
const conn = await mysql.createConnection({
  host: process.env.DB_HOST ?? "127.0.0.1",
  port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER ?? "root",
  password: process.env.DB_PASSWORD ?? "",
  multipleStatements: true,
});
try {
  const mulai = Date.now();
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${database}\``);
  const sql = gunzipSync(await readFile(berkas)).toString("utf8");
  await conn.query(sql);
  console.log(`✓ Restore ${berkas} → ${database} selesai dalam ${((Date.now() - mulai) / 1000).toFixed(1)} detik`);
} catch (e) {
  console.error("✗ Restore gagal:", e.message);
  process.exitCode = 1;
} finally {
  await conn.end();
}

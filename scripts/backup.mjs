// Backup basis data SIDIK (FR-ADM-07, NFR-08): dump SQL terkompresi + retensi.
//   node --env-file-if-exists=.env.local scripts/backup.mjs
// Jadwalkan harian (cron): 0 2 * * * cd /srv/sidik && npm run db:backup
// Folder tujuan: BACKUP_DIR (default ./backups); retensi BACKUP_RETENSI_HARI (default 30).
import { createWriteStream } from "node:fs";
import { mkdir, readdir, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { createGzip } from "node:zlib";
import mysql from "mysql2/promise";

const dir = path.resolve(process.env.BACKUP_DIR ?? "backups");
const retensi = Number(process.env.BACKUP_RETENSI_HARI ?? 30);
const database = process.env.DB_NAME ?? "sidik_db";
const conn = await mysql.createConnection({
  host: process.env.DB_HOST ?? "127.0.0.1",
  port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER ?? "root",
  password: process.env.DB_PASSWORD ?? "",
  database,
  dateStrings: true,
  timezone: "+07:00",
});

await mkdir(dir, { recursive: true });
const cap = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 13);
const berkas = path.join(dir, `${database}-${cap}.sql.gz`);
const gzip = createGzip();
const keluar = createWriteStream(berkas);
gzip.pipe(keluar);
const tulis = (s) => new Promise((ok) => (gzip.write(s) ? ok() : gzip.once("drain", ok)));

try {
  // Snapshot konsisten untuk tabel InnoDB.
  await conn.query("SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ");
  await conn.query("START TRANSACTION WITH CONSISTENT SNAPSHOT");
  await tulis(`-- Backup ${database} ${new Date().toISOString()}\nSET FOREIGN_KEY_CHECKS = 0;\nSET time_zone = '+07:00';\n\n`);
  const [tabel] = await conn.query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'");
  let total = 0;
  for (const t of tabel.map((r) => Object.values(r)[0])) {
    const [[buat]] = await conn.query(`SHOW CREATE TABLE \`${t}\``);
    await tulis(`DROP TABLE IF EXISTS \`${t}\`;\n${buat["Create Table"]};\n`);
    // Kolom generated tidak boleh diisi saat restore.
    const [kolom] = await conn.query(
      "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND EXTRA NOT LIKE '%GENERATED%' ORDER BY ORDINAL_POSITION",
      [database, t],
    );
    const nama = kolom.map((k) => `\`${k.COLUMN_NAME}\``).join(", ");
    for (let offset = 0; ; offset += 1000) {
      const [rows] = await conn.query(`SELECT ${nama} FROM \`${t}\` LIMIT 1000 OFFSET ${offset}`);
      if (rows.length === 0) break;
      const nilai = rows.map((r) => `(${Object.values(r).map((v) => conn.escape(v)).join(", ")})`).join(",\n");
      await tulis(`INSERT INTO \`${t}\` (${nama}) VALUES\n${nilai};\n`);
      total += rows.length;
    }
    await tulis("\n");
  }
  await tulis("SET FOREIGN_KEY_CHECKS = 1;\n");
  await conn.query("COMMIT");
  gzip.end();
  await new Promise((ok) => keluar.on("finish", ok));
  console.log(`✓ Backup ${tabel.length} tabel, ${total} baris → ${berkas}`);

  for (const f of await readdir(dir)) {
    const p = path.join(dir, f);
    if (f.endsWith(".sql.gz") && Date.now() - (await stat(p)).mtimeMs > retensi * 86400000) {
      await unlink(p);
      console.log(`  hapus backup lama: ${f}`);
    }
  }
} catch (e) {
  console.error("✗ Backup gagal:", e.message);
  process.exitCode = 1;
} finally {
  await conn.end();
}

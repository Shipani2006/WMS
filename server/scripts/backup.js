/**
 * Database backup: npm run db:backup
 * Writes <BACKUP_DIR or server/backups>/<database>-<date>-<time>.sql and keeps the newest 30.
 * MYSQLDUMP in .env points to mysqldump if it is not on the PATH.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../src/config/env.js';

const KEEP = 30;
const dir = process.env.BACKUP_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../backups');
const windowsDefault = 'C:/Program Files/MySQL/MySQL Server 8.0/bin/mysqldump.exe';
const tool = process.env.MYSQLDUMP || (fs.existsSync(windowsDefault) ? windowsDefault : 'mysqldump');

fs.mkdirSync(dir, { recursive: true });
const stamp = new Date().toLocaleString('sv-SE').replace(/[: ]/g, '-');
const file = path.join(dir, `${env.db.name}-${stamp}.sql`);
const run = spawnSync(tool, [
  `--host=${env.db.host}`, `--port=${env.db.port}`, `--user=${env.db.user}`,
  '--single-transaction', '--routines', '--triggers', '--no-tablespaces', '--hex-blob', `--result-file=${file}`, env.db.name,
], { env: { ...process.env, MYSQL_PWD: env.db.password }, encoding: 'utf8' }); // password not on the command line

if (run.status !== 0) {
  fs.rmSync(file, { force: true });
  console.error(`[backup] Failed: ${run.error?.message || run.stderr}`);
  process.exit(1);
}
const old = fs.readdirSync(dir).filter((f) => f.startsWith(`${env.db.name}-`) && f.endsWith('.sql')).sort().slice(0, -KEEP);
old.forEach((f) => fs.rmSync(path.join(dir, f)));
console.log(`[backup] ${file} (${Math.round(fs.statSync(file).size / 1024)} KB)`);

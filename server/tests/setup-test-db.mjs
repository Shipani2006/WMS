// Makes a fresh copy of the database for the full test run: DB_NAME_test. The real database is only read.
// Usage (from the server folder): node tests/setup-test-db.mjs
import { execFileSync } from 'node:child_process';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';

dotenv.config();
const source = process.env.DB_NAME;
const target = `${source}_test`;
const conn = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 3306, user: process.env.DB_USER, password: process.env.DB_PASSWORD || '' });
await conn.query(`DROP DATABASE IF EXISTS \`${target}\``); // only ever the _test copy
await conn.query(`CREATE DATABASE \`${target}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
execFileSync(process.execPath, ['database/migrate.js'], { env: { ...process.env, DB_NAME: target }, stdio: 'inherit' });
await conn.query('SET FOREIGN_KEY_CHECKS = 0');
const [tables] = await conn.query("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = ? AND table_type = 'BASE TABLE'", [target]);
for (const { t } of tables) {
  if (t === 'schema_migrations') continue;
  const [cols] = await conn.query(
    `SELECT a.column_name AS c FROM information_schema.columns a JOIN information_schema.columns b
       ON b.table_schema = ? AND b.table_name = a.table_name AND b.column_name = a.column_name
      WHERE a.table_schema = ? AND a.table_name = ? AND a.extra NOT LIKE '%GENERATED%'`, [source, target, t]);
  if (!cols.length) continue;
  const list = cols.map((x) => `\`${x.c}\``).join(', ');
  await conn.query(`DELETE FROM \`${target}\`.\`${t}\``);
  await conn.query(`INSERT INTO \`${target}\`.\`${t}\` (${list}) SELECT ${list} FROM \`${source}\`.\`${t}\``);
}
await conn.end();
console.log(`${target} is ready (${tables.length} tables).`);

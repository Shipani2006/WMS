/**
 * Copies the lorry photos to the backup folder: npm run photos:backup
 * Only files not copied yet are copied, and nothing is ever removed from the backup.
 * PHOTO_BACKUP_DIR in .env says where (another disk); default server/backups/photos.
 * To restore, copy the folder back to WEIGHBRIDGE_PHOTO_DIR.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../src/config/env.js';

const from = env.weighbridge.photoDir;
const to = process.env.PHOTO_BACKUP_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../backups/photos');
let copied = 0;
const names = await fs.readdir(from, { recursive: true, withFileTypes: true }).catch((e) => { if (e.code === 'ENOENT') return []; throw e; });
for (const entry of names) {
  if (!entry.isFile()) continue;
  const source = path.join(entry.parentPath, entry.name);
  const target = path.join(to, path.relative(from, source));
  await fs.mkdir(path.dirname(target), { recursive: true });
  try {
    await fs.copyFile(source, target, fs.constants.COPYFILE_EXCL);
    copied += 1;
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
  }
}
console.log(`[photos] ${copied} new file(s) copied to ${to}`);

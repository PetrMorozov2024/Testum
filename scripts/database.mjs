import EmbeddedPostgres from 'embedded-postgres';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';

export async function localDatabase(directory, port) {
  const databaseDir = resolve(directory, 'pg');
  mkdirSync(directory, { recursive: true });
  const key = resolve(directory, 'password');
  if (!existsSync(key))
    writeFileSync(key, randomBytes(24).toString('hex'), { mode: 0o600, flag: 'wx' });
  const password = readFileSync(key, 'utf8');
  const initdbFlags = ['--locale=C', '--encoding=UTF8'];
  const initialise = !existsSync(resolve(databaseDir, 'PG_VERSION'));
  // На Windows initdb подставляет путь к share в SQL в системной кодировке.
  // На время инициализации передаём ему короткий путь без кириллицы.
  let shareLink;
  if (initialise && process.platform === 'win32' && /[^\x20-\x7e]/.test(process.cwd())) {
    const { initdb } = await import('@embedded-postgres/windows-x64');
    shareLink = resolve(tmpdir(), 'testing-share-' + randomBytes(12).toString('hex'));
    symlinkSync(resolve(initdb, '../../share'), shareLink, 'junction');
    initdbFlags.push('-L', shareLink);
  }
  const db = new EmbeddedPostgres({
    databaseDir,
    port,
    user: 'postgres',
    password,
    authMethod: 'scram-sha-256',
    initdbFlags,
    postgresFlags: ['-h', '127.0.0.1'],
    onLog: () => {},
    autoRehydrateSymlinks: true,
  });
  try {
    if (initialise) await db.initialise();
  } finally {
    if (shareLink) unlinkSync(shareLink);
  }
  await db.start();
  process.env.DATABASE_URL = `postgresql://postgres:${password}@127.0.0.1:${port}/postgres`;
  process.env.DB_SYNC = 'true';
  process.env.DEMO = 'true';
  const jwtKey = resolve(directory, 'jwt');
  if (!existsSync(jwtKey))
    writeFileSync(jwtKey, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' });
  process.env.JWT_SECRET ||= readFileSync(jwtKey, 'utf8');
  return db;
}

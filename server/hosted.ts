import 'dotenv/config';
import { accessSync } from 'node:fs';
import { join } from 'node:path';

async function serve() {
  process.env.NODE_ENV = 'production';
  const { IP, HOST, PORT, JWT_SECRET, TEACHER_CODE, DB_SYNC, DEMO } = process.env;
  const port = Number(PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Проверьте PORT');
  if (DB_SYNC === 'true' || DEMO === 'true')
    throw Error('На общем сервере отключите DB_SYNC и DEMO');
  if (
    !JWT_SECRET ||
    JWT_SECRET.length < 32 ||
    !TEACHER_CODE ||
    TEACHER_CODE.length < 12 ||
    TEACHER_CODE.length > 128 ||
    JWT_SECRET === TEACHER_CODE
  )
    throw Error('Задайте разные JWT_SECRET (от 32 символов) и TEACHER_CODE (12–128 символов)');

  const client = join(__dirname, '../client');
  accessSync(join(client, 'index.html'));
  const { start } = await import('./main');
  await start(port, { host: IP || HOST || '0.0.0.0', client });
}

void serve();

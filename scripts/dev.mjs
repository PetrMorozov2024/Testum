import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
import { localDatabase } from './database.mjs';
import { createRequire } from 'node:module';

let db,
  api,
  web,
  closing = false;
async function stop() {
  if (closing) return;
  closing = true;
  await web?.close();
  await api?.close();
  await db?.stop();
}
try {
  if (!process.env.DATABASE_URL) {
    db = await localDatabase('.local', 55432);
    const client = db.getPgClient('postgres', '127.0.0.1');
    await client.connect();
    try {
      const { rows } = await client.query(
        "SELECT to_regclass('attempts') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='attempts' AND column_name='manualReview') AS upgrade",
      );
      if (rows[0].upgrade)
        await client.query(
          readFileSync(new URL('../docs/review-email-migration.sql', import.meta.url), 'utf8'),
        );
    } finally {
      await client.end();
    }
  }
  const require = createRequire(import.meta.url);
  require('ts-node').register({ project: 'server/tsconfig.json', transpileOnly: true });
  api = await require('../server/main.ts').start();
  web = await createServer({ configFile: 'client/vite.config.ts' });
  await web.listen();
  web.printUrls();
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.on(signal, () => stop().then(() => process.exit(0)));
} catch (err) {
  console.error(err);
  await stop();
  process.exit(1);
}

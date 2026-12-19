import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { localDatabase } from './database.mjs';

test('Неизвестная страница возвращает HTML с кодом 404, API сохраняет JSON', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'testum-404-'));
  process.env.TELEGRAM_DISABLED = 'true';
  const db = await localDatabase(dir, 55447);
  t.after(async () => {
    await db.stop();
    rmSync(dir, { recursive: true, force: true });
  });
  const { start } = await import('../dist/server/main.js');
  const app = await start(0, { host: '127.0.0.1', client: resolve('dist/client') });
  try {
    const url = await app.getUrl();
    for (const path of ['/123', '/missing/nested?quiz=1']) {
      const page = await fetch(url + path, { headers: { Accept: 'text/html' } });
      assert.equal(page.status, 404);
      assert.match(page.headers.get('content-type'), /text\/html/);
      const html = await page.text();
      assert.match(html, /Страница не найдена/);
      assert.match(html, /href="\/"/);
    }
    const head = await fetch(url + '/123', { method: 'HEAD' });
    assert.equal(head.status, 404);
    assert.equal(await head.text(), '');
    for (const path of ['/api/unknown', '/api/docs', '/assets/missing.js']) {
      const missing = await fetch(url + path);
      assert.equal(missing.status, 404);
      assert.equal((await missing.json()).statusCode, 404);
    }
    for (const path of ['/', '/?quiz=1', '/mark.svg', '/api/auth/config'])
      assert.equal((await fetch(url + path)).status, 200);
  } finally {
    await app.close();
  }
});

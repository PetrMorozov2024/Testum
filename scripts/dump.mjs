// Экспортируем только искусственные данные из новой временной базы.
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { localDatabase } from './database.mjs';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
require('ts-node').register({ project: 'server/tsconfig.json', transpileOnly: true });
const { entities } = require('../server/models.ts');
const { seed } = require('../server/seed.ts');
const dir = mkdtempSync(join(tmpdir(), 'testing-dump-'));
const db = await localDatabase(dir, 55434);
const source = new DataSource({ type: 'postgres', url: process.env.DATABASE_URL, entities });
try {
  await source.initialize();
  const schema = await source.driver.createSchemaBuilder().log();
  const sql = [
    '-- PostgreSQL 17. Только для пустой БД. Данные демонстрационные.',
    "SET client_encoding='UTF8';",
    'BEGIN;',
    ...schema.upQueries.map((s) => s.query + ';'),
  ];
  await source.synchronize();
  await seed(source);
  for (const table of source.entityMetadatas.map((m) => m.tableName)) {
    const [{ data }] = await source.query(
      `SELECT quote_literal(json_agg(t ORDER BY t.id)::text) AS data FROM "${table}" t`,
    );
    if (data == null) continue;
    sql.push(
      `INSERT INTO "${table}" SELECT * FROM json_populate_recordset(NULL::"${table}", ${data}::json);`,
      `SELECT setval(pg_get_serial_sequence('${table}', 'id'), max(id)) FROM "${table}";`,
    );
  }
  sql.push('COMMIT;', '');
  const dump = sql.join('\n').replace(/ +$/gm, '');
  await db.createDatabase('restore_test');
  const client = db.getPgClient('restore_test', '127.0.0.1');
  await client.connect();
  try {
    await client.query(dump);
    for (const { tableName } of source.entityMetadatas) {
      const query = `SELECT * FROM "${tableName}" ORDER BY id`;
      assert.deepEqual((await client.query(query)).rows, await source.query(query));
    }
  } finally {
    await client.end();
  }
  writeFileSync('docs/demo.sql', dump);
  console.log('Восстановление проверено для всех таблиц');
} finally {
  if (source.isInitialized) await source.destroy();
  await db.stop();
  rmSync(dir, { recursive: true, force: true });
}

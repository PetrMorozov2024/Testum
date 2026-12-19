import 'reflect-metadata';
import 'dotenv/config';
import { DataSource } from 'typeorm';
import { entities } from './models';

// Инициализация вызывается один раз, отдельно от запуска и обновления сайта.
async function init() {
  if (!process.env.DATABASE_URL) throw Error('Укажите DATABASE_URL для новой базы PostgreSQL');
  const db = new DataSource({ type: 'postgres', url: process.env.DATABASE_URL, entities });
  await db.initialize();
  try {
    const tables = await db.query(
      'SELECT 1 FROM information_schema.tables WHERE table_schema = current_schema() LIMIT 1',
    );
    if (tables.length) throw Error('База не пуста. Схема оставлена без изменений.');
    await db.synchronize();
    console.log('Схема Тестума создана без демонстрационных данных');
  } finally {
    await db.destroy();
  }
}

void init();

import { readFile, readdir } from 'node:fs/promises';
import { seedLegacyQuizzes } from './legacy-quiz-seeds.js';
import { prepareMvpCatalogV23 } from './mvp-catalog-bootstrap.js';

const directory = new URL('../../../database/migrations/', import.meta.url);

// The caller holds a transaction for the whole bootstrap.
export async function migrate(db) {
  await db.query('SELECT pg_advisory_xact_lock($1)', [581403]);
  const names = (await readdir(directory)).filter(name => /^\d+.*\.sql$/.test(name)).sort();
  for (const name of names) {
    const sql = (await readFile(new URL(name, directory), 'utf8')).trim();
    if (!sql.startsWith('BEGIN;') || !sql.endsWith('COMMIT;')) {
      throw new Error('Expected a transaction in ' + name);
    }
    await db.query(sql.slice(6, -7));
  }
}

export async function initializeDatabase(db) {
  await migrate(db);
  const catalog = await prepareMvpCatalogV23(db);
  await seedLegacyQuizzes(db);
  return catalog;
}

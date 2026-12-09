import { readFile, readdir } from 'node:fs/promises';
import { mvpCatalogEnabled, mvpPilotOpen } from './mvp-config.js';
import { prepareMvpPilotV2 } from './mvp-pilot-data.js';

const directory = new URL('../../../database/migrations/', import.meta.url);

// The caller holds a transaction, including during automatic pilot preparation.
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
  if (mvpCatalogEnabled() || mvpPilotOpen()) return prepareMvpPilotV2(db);
}

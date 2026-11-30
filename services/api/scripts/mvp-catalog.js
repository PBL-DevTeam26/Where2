import { readFile } from 'node:fs/promises';
import { pool } from '../src/db.js';
import { activateMvpRelease, analyzeCatalog, auditMvpRelease, catalogDigest, fileDigest,
  MVP_CATALOG, placeProblems, sealMvpCatalog } from '../src/mvp-catalog.js';

const [action, argument, customManifest] = process.argv.slice(2);
const filename = action === 'activate' ? customManifest : argument;
const input = filename || new URL('../../../database/seeds/mvp-catalog-v1.json', import.meta.url);

try {
  const bytes = await readFile(input);
  const value = JSON.parse(bytes.toString('utf8'));
  const fileSha256 = fileDigest(bytes);
  if (action === 'validate-place') {
    const errors = placeProblems(value, new Date().toISOString().slice(0, 10));
    if (errors.length) throw new Error(errors.join('\n'));
    console.log(JSON.stringify({ name: value.name, status: 'valid', contractVersion: value.contractVersion }));
  } else if (action === 'validate') {
    const audit = analyzeCatalog(value);
    if (audit.errors.length) throw new Error(audit.errors.join('\n'));
    console.log(JSON.stringify({ version: value.version, sha256: catalogDigest(value), fileSha256, ...audit }, null, 2));
  } else if (['prepare', 'audit', 'activate'].includes(action)) {
    if (action === 'activate' && !argument) throw new Error('Pass the previous active catalog version, or null');
    const client = await pool.connect();
    try {
      await client.query(action === 'audit' ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
      let result;
      if (action === 'prepare') {
        result = await sealMvpCatalog(client, value, fileSha256);
      } else if (action === 'activate') {
        result = await activateMvpRelease(client, value, fileSha256, argument === 'null' ? null : argument);
      } else {
        result = await auditMvpRelease(client, value, fileSha256);
      }
      const { rows: [active] } = await client.query('SELECT version FROM mvp_catalog_state WHERE singleton');
      if (!active) throw new Error('Missing MVP activation slot');
      await client.query('COMMIT');
      console.log(JSON.stringify({ version: MVP_CATALOG, activeVersion: active.version, ...result }, null, 2));
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } else {
    throw new Error('Expected validate, validate-place, prepare, audit, or activate');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}

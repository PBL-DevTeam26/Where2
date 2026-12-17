import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import 'dotenv/config';

const target = process.env.MVP_COPY_DB || '';
if (!/^explorexp_mvp_copy_[a-f0-9]+$/.test(target)) throw new Error('Set MVP_COPY_DB to a verified disposable PostgreSQL copy');
const url = new URL(process.env.DATABASE_URL);
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Expected the local Docker PostgreSQL instance');
url.pathname = '/' + target;
process.env.DATABASE_URL = url.href;
process.env.MVP_CATALOG_ENABLED = '1';

const { pool } = await import('../src/db.js');
const { createApp } = await import('../src/app.js');
const { exportFeedback, preparePilot } = await import('../src/pilot-data.js');
const { MVP_CATALOG, activateMvpRelease, auditMvpRelease, fileDigest, readMvpCatalog, sealMvpCatalog } = await import('../src/mvp-catalog.js');
const manifestBytes = await readFile(new URL('../../../database/seeds/mvp-catalog-v1.json', import.meta.url));
const manifest = JSON.parse(manifestBytes);
const fileSha256 = fileDigest(manifestBytes);
const migration = await readFile(new URL('../../../database/migrations/004_mvp_catalog.sql', import.meta.url), 'utf8');

const fingerprint = async (db, table, where = '', args = []) => {
  const { rows: [row] } = await db.query(`SELECT count(*)::int AS count, md5(string_agg(document, '' ORDER BY document)) AS hash
    FROM (SELECT (to_jsonb(row) - 'mvp_snapshot' - 'mvp_only')::text AS document FROM ${table} row ${where}) ordered`, args);
  return row;
};
const active = async db => (await db.query('SELECT version FROM mvp_catalog_state')).rows[0].version;
const fingerprints = async (db, tables) => {
  const result = [];
  for (const table of tables) result.push(await fingerprint(db, table));
  return result;
};
const historicalCatalogs = async db => [
  await fingerprint(db, 'pilot_versions', 'WHERE id<>$1', [MVP_CATALOG]),
  await fingerprint(db, 'pilot_places', 'WHERE version<>$1', [MVP_CATALOG]),
];
const client = await pool.connect();
let server;
try {
  assert.equal((await client.query('SELECT current_database()')).rows[0].current_database, target);
  const tables = ['users', 'user_answers', 'user_preferences', 'place_feedback', 'place_features', 'pilot1_feedback_archive',
    'pilot_assignments', 'pilot_participants'];
  const protectedBefore = await fingerprints(client, tables);
  const pilotBefore = await historicalCatalogs(client);
  const placesBefore = await fingerprint(client, 'places');
  const exportBefore = await exportFeedback(client);
  const pilotExportBefore = await exportFeedback(client, true);
  assert.equal(exportBefore.length, 75);
  const exportHash = createHash('sha256').update(JSON.stringify(exportBefore, null, 2)).digest('hex');

  await client.query(migration);
  await client.query(migration);
  assert.equal(await active(client), null);
  await client.query('BEGIN');
  const trial = await sealMvpCatalog(client, manifest, fileSha256);
  assert(trial.inserted);
  await client.query('ROLLBACK');
  assert(!(await client.query('SELECT 1 FROM pilot_versions WHERE id=$1', [MVP_CATALOG])).rowCount);
  assert.deepEqual(await fingerprint(client, 'places'), placesBefore);
  assert.equal(await active(client), null);

  await client.query('BEGIN');
  const saved = await sealMvpCatalog(client, manifest, fileSha256);
  const replay = await sealMvpCatalog(client, manifest, fileSha256);
  assert(saved.inserted);
  assert(!replay.inserted);
  assert.equal(saved.sha256, replay.sha256);
  assert.equal(saved.fileSha256, replay.fileSha256);
  assert.equal(await preparePilot(client), 24);
  await client.query('COMMIT');
  const { rows: [addedPlaces] } = await client.query('SELECT count(*)::int AS count FROM places WHERE mvp_only');
  assert.equal(addedPlaces.count, 28);
  assert.deepEqual(await fingerprint(client, 'places', 'WHERE NOT mvp_only'), placesBefore);
  const frozen = await readMvpCatalog(client, MVP_CATALOG);
  assert.deepEqual(frozen.audit.errors, []);
  assert.equal((await auditMvpRelease(client, manifest, fileSha256)).status, 'READY');
  await assert.rejects(auditMvpRelease(client, manifest, fileDigest(JSON.stringify(manifest))), /byte checksum/);
  const official = manifest.places.find(place => place.osmAliases.length && place.kind === 'restaurant');
  const mahalle = manifest.places.find(place => place.name.startsWith('Mahalle'));
  const [type, id] = official.osmAliases[0].id.split('/');
  const fakeOverpass = createServer((_request, response) => response.end(JSON.stringify({ elements: [
    { type, id: Number(id), lat: official.latitude, lon: official.longitude, tags: { name: 'Changed name', amenity: 'restaurant' } },
    { type: 'node', id: 1, lat: mahalle.latitude, lon: mahalle.longitude, tags: { name: 'Mahalle', amenity: 'restaurant' } },
  ] }))).listen(0, '127.0.0.1');
  await once(fakeOverpass, 'listening');
  try {
    const result = await promisify(execFile)(process.execPath, ['scripts/import-osm.js'], {
      env: { ...process.env, OVERPASS_URL: `http://127.0.0.1:${fakeOverpass.address().port}` },
    });
    assert.match(result.stdout, /Imported\/upserted 0 OSM places\. Skipped 2 MVP aliases/);
  } finally {
    await new Promise(resolve => fakeOverpass.close(resolve));
  }
  const addressByName = new Map(manifest.places.map(place => [place.name, place.address]));
  await client.query('BEGIN');
  await client.query(`INSERT INTO places(source,source_id,name,kind,latitude,longitude) VALUES('osm',$1,$2,$3,$4,$5)`,
    [official.osmAliases[0].id, 'Duplicate fixture', official.kind, official.latitude, official.longitude]);
  await assert.rejects(auditMvpRelease(client, manifest, fileSha256), /Existing OSM duplicate/);
  await client.query('ROLLBACK');
  await assert.rejects(client.query('UPDATE pilot_versions SET definition=definition WHERE id=$1', [MVP_CATALOG]), /immutable/);
  await assert.rejects(client.query('UPDATE pilot_places SET features=features WHERE version=$1', [MVP_CATALOG]), /immutable/);
  await assert.rejects(client.query('DELETE FROM pilot_places WHERE version=$1', [MVP_CATALOG]), /immutable/);
  await assert.rejects(client.query(`INSERT INTO pilot_places SELECT * FROM pilot_places WHERE version=$1 LIMIT 1`, [MVP_CATALOG]), /cannot receive/);
  await assert.rejects(client.query("UPDATE mvp_catalog_state SET version='pilot-2-v1'"), /sealed catalog/);

  server = createApp({ legacyMode: true }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}/api/v1`;
  const headers = { 'X-Explore-User': '00000000-0000-4000-8000-000000000001', 'Content-Type': 'application/json' };
  const get = async path => {
    const response = await fetch(origin + path, { headers });
    assert.equal(response.status, 200);
    return response.json();
  };
  const legacy = await get('/places');
  assert.equal(legacy.length, placesBefore.count);
  await client.query('BEGIN');
  await assert.rejects(activateMvpRelease(client, manifest, fileSha256, 'stale-reference'), /changed since release preflight/);
  const release = await activateMvpRelease(client, manifest, fileSha256, null);
  assert.equal(release.status, 'READY');
  await client.query('COMMIT');
  const published = await get('/places');
  assert.equal(published.length, 50);
  assert(published.every(place => place.contractVersion === 'mvp-features-v1'));
  for (const item of published) {
    const address = addressByName.get(item.name);
    assert.deepEqual([item.raw_tags['addr:street'], item.raw_tags['addr:housenumber'],
      item.raw_tags['addr:postcode'], item.raw_tags['addr:city']],
    [address.street, address.houseNumber, address.postcode, address.city]);
    assert.equal(item.description, manifest.places.find(place => place.name === item.name).description);
  }
  assert.deepEqual((await get('/recommendations')).items, published);
  assert.deepEqual(await get('/survey'), []);
  const blocked = await fetch(origin + '/places/' + published[0].id + '/feedback', { headers, method: 'POST', body: '{"interested":true}' });
  assert.equal(blocked.status, 409);
  await client.query('UPDATE mvp_catalog_state SET version=NULL');
  assert.equal(await active(client), null);
  assert.deepEqual(await get('/places'), legacy);

  await client.query('BEGIN');
  await client.query("UPDATE places SET description='changed in mutable identity row' WHERE id=$1", [published[0].id]);
  const again = await readMvpCatalog(client, MVP_CATALOG);
  assert.deepEqual(again.audit.errors, []);
  assert.deepEqual(again.catalog, frozen.catalog);
  await client.query('ROLLBACK');

  await client.query('BEGIN');
  await client.query('ALTER TABLE pilot_places DISABLE TRIGGER protect_mvp_place');
  await client.query(`UPDATE pilot_places SET mvp_snapshot=jsonb_set(mvp_snapshot, '{latitude}', '55.7')
    WHERE version=$1 AND place_id=$2`, [MVP_CATALOG, published[0].id]);
  assert((await readMvpCatalog(client, MVP_CATALOG)).audit.errors.includes('Stored catalog checksum differs'));
  await client.query('ROLLBACK');

  assert.deepEqual(await exportFeedback(client), exportBefore);
  assert.deepEqual(await exportFeedback(client, true), pilotExportBefore);
  assert.deepEqual(await fingerprints(client, tables), protectedBefore);
  assert.deepEqual(await historicalCatalogs(client), pilotBefore);
  console.log(JSON.stringify({ copiedHistory: exportBefore.length, exportHash, sha256: saved.sha256, fileSha256,
    placed: published.length, addedIdentities: addedPlaces.count, activeAfterRollback: await active(client), snapshotGuards: 4,
    importAliasesSkipped: 2, duplicateAudit: 'rejected' }));
} finally {
  await client.query('ROLLBACK');
  client.release();
  if (server) await new Promise(resolve => server.close(resolve));
  await pool.end();
}

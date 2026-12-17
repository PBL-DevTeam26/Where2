import { readFile } from 'node:fs/promises';
import { fileDigest, MVP_CATALOG, MVP_CATALOG_V2, MVP_CATALOG_V23, readMvpCatalog, sealMvpCatalog } from './mvp-catalog.js';

async function manifestDigest(db, version, source) {
  const lf = source.replaceAll('\r\n', '\n');
  const { rows: [existing] } = await db.query(
    "SELECT definition->>'fileSha256' AS checksum FROM pilot_versions WHERE id=$1", [version]);
  // Keep the byte checksum of an already sealed Windows checkout.
  const crlfDigest = fileDigest(lf.replaceAll('\n', '\r\n'));
  return existing?.checksum === crlfDigest ? crlfDigest : fileDigest(lf);
}

// The V2 and V2.3 manifests are deltas. Replay the locked chain to preserve
// the stable place IDs and the catalog snapshots used by the training release.
export async function prepareMvpCatalogV23(db) {
  const source = await readFile(new URL('../../../database/seeds/mvp-catalog-v2.json', import.meta.url), 'utf8');
  const { places: changes, ...metadata } = JSON.parse(source);
  await db.query('SELECT version FROM mvp_catalog_state WHERE singleton FOR UPDATE');
  const { rowCount: hasV1 } = await db.query('SELECT 1 FROM pilot_versions WHERE id=$1', [MVP_CATALOG]);
  if (!hasV1) {
    const bytes = await readFile(new URL('../../../database/seeds/mvp-catalog-v1.json', import.meta.url));
    const catalog = JSON.parse(bytes);
    const ids = new Map(changes.map(place => [place.name, place.placeId]));
    for (const { source, sourceId, name, kind, latitude, longitude, description } of catalog.places) {
      const id = ids.get(name);
      if (!id) throw new Error('Missing V2 place ID for ' + name);
      await db.query(`INSERT INTO places(id,source,source_id,name,kind,latitude,longitude,description,mvp_only)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true) ON CONFLICT(source,source_id) DO NOTHING`,
      [id, source, sourceId, name, kind, latitude, longitude, description]);
    }
    await sealMvpCatalog(db, catalog, fileDigest(bytes));
  }
  const previous = await readMvpCatalog(db, MVP_CATALOG);
  if (previous.audit.errors.length) throw new Error(previous.audit.errors.join('\n'));
  const originals = new Map(previous.rows.map(({ place_id }, index) => [place_id, previous.catalog.places[index]]));
  if (changes.length !== originals.size || new Set(changes.map(place => place.placeId)).size !== originals.size) {
    throw new Error('V2 must use the existing 50 V1 place IDs');
  }
  const places = changes.map(change => {
    const original = originals.get(change.placeId);
    if (original?.name !== change.name || original.kind !== change.kind) throw new Error('Place identity differs: ' + change.name);
    const { cuisine_asian, ...features } = change.features;
    if (cuisine_asian !== original.features.cuisine_asian) throw new Error('V1 cuisine trace differs: ' + change.name);
    const evidence = {};
    for (const [code, status] of Object.entries(features)) {
      if (change.evidence[code]) {
        const { from, to, ...record } = change.evidence[code];
        if (from !== (original.features[code] ?? 'ny feature') || to !== status) throw new Error('Evidence mismatch: ' + code);
        evidence[code] = record;
      } else {
        if (status !== (original.features[code] ?? 'unknown')) throw new Error('Missing feature evidence: ' + code);
        if (original.evidence[code]) evidence[code] = original.evidence[code];
      }
    }
    const visitDetails = { ...change.visitDetails };
    for (const [detail, code] of [['diet', 'plant_based'], ['activity', 'interactive'], ['history', 'history']]) {
      if (!visitDetails[detail] && ['primary', 'offered'].includes(features[code])) visitDetails[detail] = evidence[code].detail;
    }
    return { ...original, contractVersion: metadata.contractVersion, features, evidence,
      ...(cuisine_asian ? { v1AsianStatus: cuisine_asian } : {}),
      ...(Object.keys(visitDetails).length ? { visitDetails } : {}) };
  });
  await sealMvpCatalog(db, { ...metadata, places }, await manifestDigest(db, MVP_CATALOG_V2, source));
  const { rows } = await readMvpCatalog(db, MVP_CATALOG_V2);
  if (rows.some(row => originals.get(row.place_id)?.name !== row.name)) throw new Error('V2 place ID changed');

  const examSource = await readFile(new URL(`../../../database/seeds/${MVP_CATALOG_V23}.json`, import.meta.url), 'utf8');
  const { places: examChanges, ...examMetadata } = JSON.parse(examSource);
  const v2Places = new Map(rows.map(row => [row.place_id, row.mvp_snapshot]));
  if (examMetadata.version !== MVP_CATALOG_V23 || examChanges.length !== v2Places.size) {
    throw new Error('Exam catalog must cover the locked V2 places');
  }
  const examPlaces = examChanges.map(({ placeId, name, kind, features, evidence }) => {
    const snapshot = v2Places.get(placeId);
    if (snapshot?.name !== name || snapshot.kind !== kind) throw new Error('Exam place identity differs: ' + name);
    return { ...snapshot, placeId, features, evidence };
  });
  const exam = await sealMvpCatalog(db, { ...examMetadata, places: examPlaces }, await manifestDigest(db, MVP_CATALOG_V23, examSource));
  await db.query('UPDATE mvp_catalog_state SET version=$1 WHERE singleton AND version IS DISTINCT FROM $1', [MVP_CATALOG_V23]);
  return { catalogVersion: MVP_CATALOG_V23, catalogInserted: exam.inserted };
}

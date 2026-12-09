import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { matchCatalogVenue } from './mvp-identity.js';
import { mvpCatalogEnabled } from './mvp-config.js';

export const contract = JSON.parse(readFileSync(new URL('../../../database/seeds/mvp-feature-contract-v1.json', import.meta.url), 'utf8'));
export const MVP_CATALOG = 'mvp-catalog-v1';
export const MVP_CATALOG_V2 = 'mvp-catalog-v2';
export const MVP_CATALOG_V23 = 'mvp-catalog-v2.3-exam-2026-12-09';
export const contractV2 = JSON.parse(readFileSync(new URL('../../../database/seeds/mvp-feature-contract-v2.json', import.meta.url), 'utf8'));
const text = value => typeof value === 'string' && value.trim().length > 0;
const collection = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const osmId = /^(node|way|relation)\/\d+$/;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const fileDigest = bytes => createHash('sha256').update(bytes).digest('hex');

function safeUrl(value) {
  if (!text(value)) return false;
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) && Boolean(url.hostname) && !url.username && !url.password;
  } catch { return false; }
}

function validDate(value, asOf) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return false;
  const date = new Date(value);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value && value <= asOf;
}

function evidenceOk(record, asOf) {
  return collection(record) && ['official', 'osm', 'vetted_secondary'].includes(record.type) &&
    safeUrl(record.url) && text(record.detail) && validDate(record.checkedOn, asOf);
}

export function placeProblems(place, asOf, contract = featureContract(place?.contractVersion)) {
  const errors = [];
  if (!collection(place)) return ['Expected a place record'];
  if (place.contractVersion !== contract.version) errors.push('Invalid feature contract version');
  if (!contract.kinds.includes(place.kind) || !text(place.name) || !text(place.sourceId) ||
      !['osm', 'official'].includes(place.source) ||
      (place.source === 'osm' && !osmId.test(place.sourceId)) ||
      (place.source === 'official' && !safeUrl(place.sourceId))) errors.push('Invalid place identity');
  const address = place.address;
  if (!collection(address) || !text(address.street) || !text(address.houseNumber) ||
      !/^\d{4}$/.test(address.postcode ?? '') || !text(address.city) ||
      !evidenceOk(place.addressEvidence, asOf)) errors.push('Incomplete structured address or evidence');
  if (!Array.isArray(place.importNames) || !place.importNames.length || !place.importNames.every(text) ||
      !Array.isArray(place.osmAliases) || place.osmAliases.some(alias => !osmId.test(alias?.id) ||
        alias.type !== 'osm' || alias.url !== 'https://www.openstreetmap.org/' + alias.id ||
        !evidenceOk(alias, asOf))) errors.push('Invalid OSM venue crosswalk');
  if (place.source === 'official' && !place.osmAliases?.length &&
      (place.osmSearch?.type !== 'osm' || !evidenceOk(place.osmSearch, asOf))) {
    errors.push('Missing documented OSM lookup');
  }
  if (!Number.isFinite(place.latitude) || !Number.isFinite(place.longitude) ||
      Math.abs(place.latitude) > 90 || Math.abs(place.longitude) > 180 ||
      !evidenceOk(place.location, asOf)) errors.push('Missing valid coordinates or location evidence');
  if (place.source === 'osm' && place.location?.url !== 'https://www.openstreetmap.org/' + place.sourceId) {
    errors.push('OSM location evidence does not match the place identity');
  }
  if (!text(place.description) || !Array.isArray(place.descriptionEvidence) || !place.descriptionEvidence.length ||
      !place.descriptionEvidence.every(record => evidenceOk(record, asOf)) ||
      !safeUrl(place.website) || !evidenceOk(place.access, asOf) ||
      !['public', 'reservation', 'limited'].includes(place.access?.status)) errors.push('Incomplete presentation or access evidence');

  const codes = contract.features.filter(feature => feature.kind === place.kind).map(feature => feature.code);
  if (!collection(place.features) || !collection(place.evidence)) return [...errors, 'Missing feature states or evidence'];
  if (Object.keys(place.features).length !== codes.length || codes.some(code => !contract.states.includes(place.features[code]))) {
    errors.push('Provide one valid state per applicable feature');
  }
  if (!codes.some(code => place.features[code] === 'primary')) errors.push('At least one documented primary feature is required');
  for (const code of codes) {
    if (place.features[code] !== 'unknown' && !evidenceOk(place.evidence[code], asOf)) errors.push('Missing evidence for ' + code);
  }
  if (Object.keys(place.evidence).some(code => !codes.includes(code) || place.features[code] === 'unknown')) {
    errors.push('Evidence is only valid for known states in this domain');
  }
  return errors;
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!collection(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
}

const identity = place => place.source + ':' + place.sourceId;

export function catalogDigest(catalog) {
  const places = [...catalog.places].sort((a, b) => identity(a) < identity(b) ? -1 : identity(a) > identity(b) ? 1 : 0);
  return fileDigest(JSON.stringify(canonical({ ...catalog, places })));
}

const featureContract = version => version === contractV2.version ? contractV2 : contract;
const featureContractDigest = definition => fileDigest(JSON.stringify(canonical(definition)));
const contractDigest = featureContractDigest(contract);

export function analyzeCatalog(catalog) {
  const errors = [];
  if (!collection(catalog) || !Array.isArray(catalog.places) || catalog.places.some(place => !collection(place))) {
    return { errors: ['Expected a catalog with place records'], byKind: {} };
  }
  const contract = featureContract(catalog.contractVersion);
  const isExam = catalog.version === MVP_CATALOG_V23;
  const versions = contract === contractV2 ? [MVP_CATALOG_V2, MVP_CATALOG_V23] : [MVP_CATALOG];
  if (!versions.includes(catalog.version) || catalog.contractVersion !== contract.version ||
      (isExam && catalog.encoderVersion !== contractV2.encoder) ||
      !validDate(catalog.verifiedOn, '9999-12-31')) errors.push('Invalid catalog metadata');
  if (isExam && (catalog.places.some(place => !uuid.test(place.placeId ?? '')) ||
      new Set(catalog.places.map(place => place.placeId)).size !== catalog.places.length)) {
    errors.push('Exam catalog requires unique stable place IDs');
  }
  for (const place of catalog.places) {
    errors.push(...placeProblems(place, catalog.verifiedOn).map(error => (place?.name ?? '?') + ': ' + error));
    if (!(place.latitude >= 55.59 && place.latitude <= 55.81 && place.longitude >= 12.32 && place.longitude <= 12.67)) {
      errors.push(place.name + ': Outside the approved Copenhagen area');
    }
  }
  if (new Set(catalog.places.map(identity)).size !== catalog.places.length) errors.push('Duplicate place identity');
  const venueIds = catalog.places.flatMap(place => [
    ...(place.source === 'osm' ? [place.sourceId] : []),
    ...(Array.isArray(place.osmAliases) ? place.osmAliases.map(alias => alias?.id) : []),
  ]);
  if (new Set(venueIds).size !== venueIds.length) errors.push('Duplicate OSM venue identity');
  const addressPoints = new Set(catalog.places.filter(place => place.source === 'official').map(place => place.location?.url));
  if (catalog.places.some(place => Array.isArray(place.osmAliases) &&
      place.osmAliases.some(alias => addressPoints.has(alias?.url)))) errors.push('An OSM address point is used as a venue alias');
  const byKind = {};
  for (const kind of contract.kinds) {
    const places = catalog.places.filter(place => place.kind === kind);
    const codes = contract.features.filter(feature => feature.kind === kind).map(feature => feature.code);
    if (places.length !== 25) errors.push('Expected 25 places for ' + kind);
    const counts = new Map();
    const positivePatterns = new Set();
    for (const place of places) {
      const pattern = codes.map(code => place.features?.[code]).join(',');
      if (!counts.has(pattern)) counts.set(pattern, []);
      counts.get(pattern).push(place.name);
      positivePatterns.add(codes.map(code => ['primary', 'offered'].includes(place.features?.[code]) ? place.features[code] : '-').join(','));
    }
    if (positivePatterns.size < 5) errors.push('Insufficient positive feature combinations for ' + kind);
    const coverage = Object.fromEntries(codes.map(code => {
      const byState = Object.fromEntries(contract.states.map(state => [state, places.filter(place => place.features?.[code] === state).length]));
      const minimum = ['cuisine_indian', 'cuisine_japanese_inspired'].includes(code) ? 2 : 4;
      if (byState.primary + byState.offered < minimum) errors.push('Insufficient coverage for ' + code);
      if (byState.primary > places.length * 0.6) errors.push('Primary focus dominates the domain: ' + code);
      return [code, byState];
    }));
    byKind[kind] = { places: places.length, coverage, positiveCombinations: positivePatterns.size,
      stateCombinations: counts.size, sharedStateGroups: [...counts.values()].filter(names => names.length > 1) };
  }
  return { errors, byKind };
}

export async function readMvpCatalog(db, version) {
  const { rows: [entry] } = await db.query('SELECT definition FROM pilot_versions WHERE id=$1', [version]);
  if (entry?.definition.type !== 'mvp_catalog' || entry.definition.status !== 'sealed') throw new Error('Sealed MVP catalog not found');
  const { rows } = await db.query(`SELECT p.place_id, p.features, p.evidence, p.mvp_snapshot,
    p.name, p.kind, p.description, p.source_id, p.anchor, live.source, live.source_id AS live_source_id,
    live.kind AS live_kind FROM pilot_places p JOIN places live ON live.id=p.place_id
    WHERE p.version=$1 ORDER BY p.name,p.place_id`, [version]);
  const places = rows.map(({ features, evidence, mvp_snapshot }) => ({ ...mvp_snapshot, features, evidence }));
  const { contractVersion, verifiedOn, encoderVersion } = entry.definition;
  const catalog = { version, contractVersion, verifiedOn, places, ...(encoderVersion ? { encoderVersion } : {}) };
  const audit = analyzeCatalog(catalog);
  if (catalogDigest(catalog) !== entry.definition.sha256) audit.errors.push('Stored catalog checksum differs');
  if (entry.definition.contractSha256 !== featureContractDigest(featureContract(catalog.contractVersion))) audit.errors.push('Locked feature contract differs');
  rows.forEach((row, index) => {
    const place = places[index];
    if (row.name !== place.name || row.description !== place.description || row.kind !== place.kind ||
        row.source_id !== place.sourceId || row.source !== place.source || row.live_source_id !== place.sourceId ||
        row.live_kind !== place.kind || (place.placeId && row.place_id !== place.placeId) ||
        row.anchor) audit.errors.push('Inconsistent catalog identity: ' + row.name);
  });
  return { catalog, rows, audit, sha256: entry.definition.sha256, fileSha256: entry.definition.fileSha256 };
}

async function importedDuplicates(db, catalog) {
  const { rows } = await db.query(`SELECT source_id,kind,latitude,longitude,name,raw_tags FROM places WHERE source='osm'`);
  return rows.flatMap(row => {
    const venue = matchCatalogVenue(catalog.places, { sourceId: row.source_id, kind: row.kind,
      latitude: row.latitude, longitude: row.longitude, tags: { name: row.name, ...row.raw_tags } });
    return venue && (venue.source !== 'osm' || venue.sourceId !== row.source_id)
      ? ['Existing OSM duplicate ' + row.source_id + ' for ' + venue.name] : [];
  });
}

export async function auditMvpRelease(db, catalog, manifestFileSha256) {
  const { audit, sha256, fileSha256 } = await readMvpCatalog(db, MVP_CATALOG);
  const { rows: [checks] } = await db.query(`SELECT count(*)::int AS guards FROM pg_trigger
    WHERE (tgrelid,tgname) IN (('pilot_versions'::regclass,'protect_mvp_version'),
      ('pilot_places'::regclass,'protect_mvp_place'),('mvp_catalog_state'::regclass,'check_active_mvp_catalog'))
    AND tgenabled IN ('O','A')`);
  if (checks.guards !== 3) audit.errors.push('A catalog integrity trigger is disabled or missing');
  if (sha256 !== catalogDigest(catalog)) audit.errors.push('Stored snapshots differ from the checked manifest');
  if (fileSha256 !== manifestFileSha256) audit.errors.push('Stored manifest byte checksum differs');
  audit.errors.push(...await importedDuplicates(db, catalog));
  if (audit.errors.length) throw new Error(audit.errors.join('\n'));
  return { status: 'READY', sha256, fileSha256, ...audit };
}

export async function activateMvpRelease(db, catalog, manifestFileSha256, previousVersion) {
  const { rows: [current] } = await db.query('SELECT version FROM mvp_catalog_state WHERE singleton FOR UPDATE');
  if (!current || current.version !== previousVersion) throw new Error('Active catalog changed since release preflight');
  const audit = await auditMvpRelease(db, catalog, manifestFileSha256);
  await db.query('UPDATE mvp_catalog_state SET version=$1 WHERE singleton', [catalog.version]);
  return { previousVersion, ...audit };
}

export async function sealMvpCatalog(db, catalog, manifestFileSha256) {
  const audit = analyzeCatalog(catalog);
  if (audit.errors.length) throw new Error(audit.errors.join('\n'));
  if (!/^[a-f0-9]{64}$/.test(manifestFileSha256 ?? '')) throw new Error('Missing manifest byte checksum');
  const duplicates = await importedDuplicates(db, catalog);
  if (duplicates.length) throw new Error(duplicates.join('\n'));
  const { version, contractVersion, verifiedOn, encoderVersion } = catalog;
  const sha256 = catalogDigest(catalog);
  const info = { type: 'mvp_catalog', contractVersion, contractSha256: featureContractDigest(featureContract(contractVersion)),
    verifiedOn, sha256, fileSha256: manifestFileSha256, ...(encoderVersion ? { encoderVersion } : {}) };
  // Caller holds a transaction. The unique version insertion also serializes parallel imports.
  const created = await db.query('INSERT INTO pilot_versions(id,definition) VALUES($1,$2) ON CONFLICT DO NOTHING',
    [version, { ...info, status: 'building' }]);
  if (created.rowCount) {
    for (const { features, evidence, ...place } of catalog.places) {
      const { source, sourceId, name, kind, latitude, longitude, description } = place;
      if (!place.placeId) {
        await db.query(`INSERT INTO places(source,source_id,name,kind,latitude,longitude,description,mvp_only)
          VALUES($1,$2,$3,$4,$5,$6,$7,true) ON CONFLICT(source,source_id) DO NOTHING`,
        [source, sourceId, name, kind, latitude, longitude, description]);
      }
      const { rowCount } = await db.query(`INSERT INTO pilot_places(version,place_id,source_id,kind,name,description,features,evidence,mvp_snapshot)
        SELECT $1,id,$3,$4,$5,$6,$7,$8,$9 FROM places WHERE source=$2 AND source_id=$3 AND kind=$4
        AND ($10::uuid IS NULL OR id=$10)`,
      [version, source, sourceId, kind, name, description, features, evidence, place, place.placeId ?? null]);
      if (rowCount !== 1) throw new Error('Cannot resolve place for catalog: ' + name);
    }
    await db.query('UPDATE pilot_versions SET definition=$2 WHERE id=$1', [version, { ...info, status: 'sealed' }]);
  }
  const existing = await readMvpCatalog(db, version);
  if (existing.sha256 !== sha256 || existing.fileSha256 !== manifestFileSha256 || existing.audit.errors.length) {
    throw new Error('Locked catalog does not match input or audit');
  }
  return { inserted: Boolean(created.rowCount), sha256, fileSha256: manifestFileSha256, ...existing.audit };
}

export async function activeMvpPlaces(db) {
  if (!mvpCatalogEnabled()) return null;
  const { rows } = await db.query(`SELECT s.version,p.place_id,p.features,p.mvp_snapshot
    FROM mvp_catalog_state s LEFT JOIN pilot_places p ON s.version=p.version
    WHERE s.singleton ORDER BY p.name,p.place_id`);
  if (!rows[0]?.version) return null;
  if (!rows[0]?.mvp_snapshot) throw new Error('Active MVP catalog has no places');
  return { version: rows[0].version, items: rows.map(({ place_id: id, features, mvp_snapshot: place }) =>
    ({ id, ...mvpPlaceView(place), features, contractVersion: place.contractVersion })) };
}

export function mvpPlaceView(place) {
  return { name: place.name, kind: place.kind, latitude: place.latitude, longitude: place.longitude,
    description: place.description, visitDetails: place.visitDetails, raw_tags: { website: place.website, 'addr:street': place.address.street,
      'addr:housenumber': place.address.houseNumber, 'addr:postcode': place.address.postcode, 'addr:city': place.address.city } };
}

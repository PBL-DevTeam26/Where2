import { isDeepStrictEqual } from 'node:util';
import { readFile } from 'node:fs/promises';
import { fileDigest, MVP_CATALOG, MVP_CATALOG_V2, MVP_CATALOG_V23, readMvpCatalog, sealMvpCatalog } from './mvp-catalog.js';
import { buildProfile, MVP_PILOT, pilotDefinition, quizAnswers, selectMvpPilotPlaces,
  validateMvpPilotDefinition } from './mvp-pilot-domain.js';
import { buildProfileV2, MVP_PILOT_V2, MVP_PILOT_V23, ORDINAL_PILOTS, pilotDefinitionV2, pilotDefinitionV23,
  quizStepsV2, validateAssignments } from './mvp-pilot-v2.js';

async function sealRun(db, version, specification, catalogSha256) {
  const definition = { ...specification, catalogSha256 };
  const inserted = await db.query(`INSERT INTO mvp_pilot_runs(version,catalog_version,definition)
    VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, [version, definition.catalogVersion, definition]);
  const { rows: [run] } = await db.query('SELECT catalog_version,definition FROM mvp_pilot_runs WHERE version=$1', [version]);
  if (run?.catalog_version !== definition.catalogVersion || !isDeepStrictEqual(run.definition, definition)) {
    throw new Error('Pilot run differs from the locked definition: ' + version);
  }
  return Boolean(inserted.rowCount);
}

export async function prepareMvpPilot(db) {
  validateMvpPilotDefinition();
  const { rows: [active] } = await db.query('SELECT version FROM mvp_catalog_state WHERE singleton');
  if (active?.version !== MVP_CATALOG) throw new Error('The approved MVP catalog must be active');
  const { rows, audit, sha256 } = await readMvpCatalog(db, MVP_CATALOG);
  if (audit.errors.length) throw new Error(audit.errors.join('\n'));
  selectMvpPilotPlaces(rows, 'readiness');
  const definition = { ...pilotDefinition, catalogSha256: sha256 };
  const inserted = await db.query(`INSERT INTO mvp_pilot_runs(version,catalog_version,definition)
    VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, [MVP_PILOT, MVP_CATALOG, definition]);
  const run = await readMvpPilot(db);
  if (!run || !isDeepStrictEqual(run.definition, definition)) throw new Error('MVP pilot run already has a different locked definition');
  return { version: run.version, catalogVersion: run.catalog_version, inserted: Boolean(inserted.rowCount) };
}

export async function prepareMvpPilotV2(db) {
  const source = await readFile(new URL('../../../database/seeds/mvp-catalog-v2.json', import.meta.url));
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
  const sealed = await sealMvpCatalog(db, { ...metadata, places }, fileDigest(source));
  const { rows } = await readMvpCatalog(db, MVP_CATALOG_V2);
  if (rows.some(row => originals.get(row.place_id)?.name !== row.name)) throw new Error('V2 place ID changed');
  validateAssignments(pilotDefinitionV2, rows);
  const inserted = await sealRun(db, MVP_PILOT_V2, pilotDefinitionV2, sealed.sha256);

  const examSource = await readFile(new URL(`../../../database/seeds/${MVP_CATALOG_V23}.json`, import.meta.url));
  const { places: examChanges, ...examMetadata } = JSON.parse(examSource);
  const pilotPlaces = new Map(rows.map(row => [row.place_id, row.mvp_snapshot]));
  if (examMetadata.version !== MVP_CATALOG_V23 || examChanges.length !== pilotPlaces.size) {
    throw new Error('Exam catalog must cover the locked V2 places');
  }
  const examPlaces = examChanges.map(({ placeId, name, kind, features, evidence }) => {
    const snapshot = pilotPlaces.get(placeId);
    if (snapshot?.name !== name || snapshot.kind !== kind) throw new Error('Exam place identity differs: ' + name);
    return { ...snapshot, placeId, features, evidence };
  });
  const exam = await sealMvpCatalog(db, { ...examMetadata, places: examPlaces }, fileDigest(examSource));
  validateAssignments(pilotDefinitionV23, examPlaces.map(place => ({ place_id:place.placeId, kind:place.kind })));
  const followupInserted = await sealRun(db, MVP_PILOT_V23, pilotDefinitionV23, exam.sha256);
  await db.query('UPDATE mvp_catalog_state SET version=$1 WHERE singleton AND version IS DISTINCT FROM $1', [MVP_CATALOG_V23]);
  return { version: MVP_PILOT_V2, catalogVersion: MVP_CATALOG_V23, catalogInserted: exam.inserted, inserted, followupInserted };
}

export async function readMvpPilot(db, lock = false, userId = null) {
  const { rows: [run] } = await db.query(`SELECT r.* FROM mvp_pilot_runs r
    JOIN pilot_versions c ON c.id=r.catalog_version
    CROSS JOIN mvp_catalog_state s
    CROSS JOIN LATERAL (SELECT EXISTS (
      SELECT FROM mvp_pilot_participants p WHERE p.version=r.version AND p.user_id=$2) AS enrolled,
      r.version=$3 AND s.version=$4 AND
        (SELECT count(*) FROM mvp_pilot_participants p WHERE p.version=r.version AND p.slot IS NOT NULL) < $5
        AS original_slot_open) choice
    WHERE s.singleton AND r.version=ANY($1) AND c.definition->>'sha256'=r.definition->>'catalogSha256'
      AND (choice.enrolled OR choice.original_slot_open OR r.catalog_version=s.version)
    ORDER BY choice.enrolled DESC, choice.original_slot_open DESC, r.version
    LIMIT 1 ${lock ? 'FOR UPDATE OF r' : ''}`, [[MVP_PILOT, ...ORDINAL_PILOTS], userId, MVP_PILOT_V2,
    MVP_CATALOG_V23, Object.keys(pilotDefinitionV2.assignments).length]);
  return run;
}

function reconstructProfile(quizzes, recorded) {
  for (const quiz of quizzes) {
    const raw = Object.entries(recorded[quiz.id] ?? {}).map(([questionId, optionId]) => ({ questionId, optionId }));
    if (!quizAnswers(quiz, raw)) throw new Error('Export contains incomplete or invalid saved quiz answers');
  }
  return buildProfile(quizzes, recorded);
}

export async function exportMvpFeedback(db, version = MVP_PILOT) {
  const versions = Array.isArray(version) ? version : [version];
  const v2 = versions.every(id => ORDINAL_PILOTS.includes(id));
  if (!versions.length || (!v2 && (versions.length !== 1 || versions[0] !== MVP_PILOT))) {
    throw new Error('Select only compatible MVP pilot versions');
  }
  const { rows } = await db.query(`SELECT a.user_id,a.place_id,p.kind,${v2 ? 'a.rating AS label' : "a.response='yes' AS label"},
    a.preferences,p.features AS place_features,p.name AS place_name,a.version AS pilot_version,
    a.catalog_version,a.position,
    r.definition->>'quizVersion' AS quiz_version,r.definition->>'profileVersion' AS profile_version,
    r.definition->>'contractVersion' AS contract_version,r.definition->>'encoderVersion' AS encoder_version,
    (r.definition->>'round')::int AS round,
    to_char(a.profile_as_of AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS profile_as_of,
    to_char(a.rated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS rated_at,
    u.quiz_answers,r.definition AS run_definition
    FROM mvp_pilot_assignments a JOIN mvp_pilot_runs r USING (version,catalog_version)
    JOIN mvp_pilot_participants u USING (version,user_id)
    JOIN pilot_places p ON (p.version,p.place_id)=(a.catalog_version,a.place_id)
    WHERE a.version=ANY($1) AND a.response=ANY($2) ORDER BY a.version,a.user_id,a.position`,
  [versions, v2 ? ['rated'] : ['yes', 'no']]);
  return rows.map(({ quiz_answers, run_definition, ...row }) => {
    const reconstructed = v2 ? buildProfileV2(run_definition, quiz_answers) : reconstructProfile(run_definition.quizzes, quiz_answers);
    if (v2 && (quizStepsV2(run_definition, quiz_answers).length !== Object.keys(quiz_answers).length ||
        !Number.isInteger(row.label) || row.label < 1 || row.label > 5)) throw new Error('Invalid V2 rating or quiz snapshot');
    if (!isDeepStrictEqual(reconstructed, row.preferences)) {
      throw new Error('Frozen MVP profile differs from saved quiz answers');
    }
    return v2 ? { ...row, rating: row.label, profile_snapshot: row.preferences, preferences: row.preferences.features } : row;
  });
}
